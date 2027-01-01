import type { Brush, Stroke } from '../types';

/*
 * Photoshop's paint symmetry: each stroke painted again mirrored across
 * axes or a curve (a circle, a wave, a spiral) or turned round a center, as
 * the brush draws. The copies are made as the layer is drawn, so a stroke
 * changed changes its copies. Pure.
 */

export type SymmetryKind =
  | 'none'
  | 'vertical'
  | 'horizontal'
  | 'dual'
  | 'diagonal'
  | 'wavy'
  | 'circle'
  | 'spiral'
  | 'parallel'
  | 'radial'
  | 'mandala';

export const SYMMETRY_KINDS: readonly SymmetryKind[] = [
  'none',
  'vertical',
  'horizontal',
  'dual',
  'diagonal',
  'wavy',
  'circle',
  'spiral',
  'parallel',
  'radial',
  'mandala',
];

/**
 * Where the axes are: their center (0–1 of the picture), how far they are
 * turned (degrees, clockwise), radial and mandala, how many segments, and
 * a curve's `size` (of the picture's shorter side): a circle's radius, a
 * wave's length, the gap between a spiral's turns or between parallel
 * lines.
 */
export type Symmetry = {
  /** `tile`: on every picture round this one, as if it repeats; only while a stroke is painted (`tiledStrokes`). */
  kind: SymmetryKind | 'tile';
  x: number;
  y: number;
  angle: number;
  segments: number;
  size: number;
};

/** A symmetry as it is kept, made valid; null for none. */
export function normalizeSymmetry(value: unknown): Symmetry | null {
  if (typeof value !== 'object' || value === null) return null;
  const given = value as Record<string, unknown>;
  const kind = SYMMETRY_KINDS.find((each) => each === given.kind);
  if (!kind || kind === 'none') return null;
  const number = (key: string, usual: number, least: number, most: number) => {
    const n = given[key];
    return typeof n === 'number' && Number.isFinite(n)
      ? Math.min(most, Math.max(least, n))
      : usual;
  };
  // Its middle goes where a crop leaves it, past the picture too.
  const [least, most] = [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY];
  return {
    kind,
    x: number('x', 0.5, least, most),
    y: number('y', 0.5, least, most),
    angle: number('angle', 0, -180, 180),
    segments: Math.round(number('segments', 6, MIN_SEGMENTS, MAX_SEGMENTS)),
    size: number('size', 0.25, 0.01, most),
  };
}

/**
 * One copy: turned by `turn` degrees, mirrored across the axis at `mirror`
 * degrees (clockwise from across), or across the symmetry's curve (which
 * of them: parallel lines are two).
 */
type Copy =
  | { turn: number }
  | { mirror: number }
  | { curve: number }
  | { across: number; down: number };

/** The pictures round one that repeats, itself first. */
const TILES: Copy[] = [
  [0, 0],
  ...[-1, 0, 1].flatMap((down) =>
    [-1, 0, 1].flatMap((across) => (down || across ? [[across, down]] : [])),
  ),
].map(([across, down]) => ({ across, down }));

export const MIN_SEGMENTS = 2;
export const MAX_SEGMENTS = 12;

function copiesOf({ kind, angle, segments }: Symmetry): Copy[] {
  const n = Math.round(
    Math.min(MAX_SEGMENTS, Math.max(MIN_SEGMENTS, segments)),
  );
  switch (kind) {
    case 'vertical':
      return [{ turn: 0 }, { mirror: 90 + angle }];
    case 'horizontal':
      return [{ turn: 0 }, { mirror: angle }];
    case 'dual':
      return [
        { turn: 0 },
        { mirror: 90 + angle },
        { mirror: angle },
        { turn: 180 },
      ];
    // From the bottom left to the top right.
    case 'diagonal':
      return [{ turn: 0 }, { mirror: angle - 45 }];
    case 'radial':
      return Array.from({ length: n }, (_, k) => ({ turn: (k * 360) / n }));
    case 'wavy':
    case 'circle':
    case 'spiral':
      return [{ turn: 0 }, { curve: 0 }];
    // Three bands down the picture: the middle one's strokes into each side.
    case 'parallel':
      return [{ turn: 0 }, { curve: 0 }, { curve: 1 }];
    case 'mandala':
      return Array.from({ length: n }, (_, k) => [
        { turn: (k * 360) / n },
        { mirror: 90 + angle + (k * 180) / n },
      ]).flat();
    case 'tile':
      return TILES;
    default:
      return [{ turn: 0 }];
  }
}

const wrap = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** The brush of a copy: its tip turned or mirrored with the stroke. */
function brushOf(
  brush: Brush,
  copy: { turn: number } | { mirror: number },
): Brush {
  const angle = brush.angle ?? 0;
  if ('turn' in copy) {
    // A tip that follows the stroke turns with it already.
    return brush.follow ? brush : { ...brush, angle: wrap(angle + copy.turn) };
  }
  // Mirrored, the tip's own up and down change places.
  return {
    ...brush,
    angle: wrap(brush.follow ? -angle : 2 * copy.mirror - angle),
    flipY: !brush.flipY,
  };
}

/** Where a point (pixels) lands across a curve, and the curve's way there (degrees, clockwise from across). */
type Across = (x: number, y: number) => [number, number, number];

const degrees = (radians: number) => (radians * 180) / Math.PI;

/**
 * The mirrors across the symmetry's curves, in pixels: a point goes to the
 * other side of the nearest point on one, as far again. A wave and
 * parallel lines run down the picture, as Vertical's axis.
 */
function curveMirrors(
  { kind, angle, size }: Symmetry,
  cx: number,
  cy: number,
  short: number,
): Across[] {
  const t =
    ((angle + (kind === 'wavy' || kind === 'parallel' ? 90 : 0)) * Math.PI) /
    180;
  const [cos, sin] = [Math.cos(t), Math.sin(t)];
  const scale = Math.max(1, size * short);
  // The curve's own frame: across its axis (u) and across that (v).
  const local = (x: number, y: number) => [
    cos * (x - cx) + sin * (y - cy),
    -sin * (x - cx) + cos * (y - cy),
  ];
  const back = (
    u: number,
    v: number,
    du: number,
    dv: number,
  ): [number, number, number] => [
    cx + cos * u - sin * v,
    cy + sin * u + cos * v,
    degrees(Math.atan2(sin * du + cos * dv, cos * du - sin * dv)),
  ];
  const mirrored = (
    [u, v]: number[],
    [nu, nv, du, dv]: number[],
  ): [number, number, number] => back(2 * nu - u, 2 * nv - v, du, dv);
  if (kind === 'parallel') {
    // The left one first (its v is the way to the left).
    return [scale / 2, -scale / 2].map((at) => (x: number, y: number) => {
      const [u, v] = local(x, y);
      return mirrored([u, v], [u, at, 1, 0]);
    });
  }
  if (kind === 'circle') {
    return [
      (x, y) => {
        const [u, v] = local(x, y);
        const r = Math.hypot(u, v);
        if (r === 0) return back(scale, 0, 0, 1);
        return mirrored([u, v], [(u / r) * scale, (v / r) * scale, -v, u]);
      },
    ];
  }
  if (kind === 'wavy') {
    // A sine a `scale` long and a quarter of that high.
    const k = (2 * Math.PI) / scale;
    const height = scale / 4;
    const distance = (s: number, u: number, v: number) =>
      (s - u) ** 2 + (height * Math.sin(k * s) - v) ** 2;
    return [
      (x, y) => {
        const [u, v] = local(x, y);
        // The nearest of a wave's length round it, then closer by halving.
        let best = u;
        for (let i = -16; i <= 16; i++) {
          const s = u + (i / 32) * scale;
          if (distance(s, u, v) < distance(best, u, v)) best = s;
        }
        for (let step = scale / 64; step > 1e-4; step /= 2) {
          for (const s of [best - step, best + step]) {
            if (distance(s, u, v) < distance(best, u, v)) best = s;
          }
        }
        const slope = height * k * Math.cos(k * best);
        return mirrored([u, v], [best, height * Math.sin(k * best), 1, slope]);
      },
    ];
  }
  // An Archimedean spiral out from the center, a `scale` between its turns.
  const b = scale / (2 * Math.PI);
  const at = (q: number) => [b * q * Math.cos(q), b * q * Math.sin(q)];
  const distance = (q: number, u: number, v: number) => {
    const [su, sv] = at(q);
    return (su - u) ** 2 + (sv - v) ** 2;
  };
  return [
    (x, y) => {
      const [u, v] = local(x, y);
      const turn = (Math.atan2(v, u) + 2 * Math.PI) % (2 * Math.PI);
      // The arm nearest along the line out from the center, then the nearest
      // point round it.
      const arm = Math.max(
        0,
        Math.round((Math.hypot(u, v) / b - turn) / (2 * Math.PI)),
      );
      let best = turn + 2 * Math.PI * arm;
      for (let step = 0.5; step > 1e-5; step /= 2) {
        for (const q of [best - step, best + step]) {
          if (q >= 0 && distance(q, u, v) < distance(best, u, v)) best = q;
        }
      }
      const [su, sv] = at(best);
      const du = b * (Math.cos(best) - best * Math.sin(best));
      const dv = b * (Math.sin(best) + best * Math.cos(best));
      return mirrored([u, v], [su, sv, du, dv]);
    },
  ];
}

/**
 * Each of `strokes` with its copies (itself first), on a `width` ×
 * `height` picture: across its own symmetry, or its layer's. The copies are
 * made in pixels, so a mirror is true on a picture that is not square.
 */
export function symmetricStrokes(
  strokes: readonly Stroke[],
  symmetry: Symmetry,
  width: number,
  height: number,
): Stroke[][] {
  const by = new Map<Symmetry, (stroke: Stroke) => Stroke[]>();
  return strokes.map((stroke) => {
    const across = stroke.symmetry ?? symmetry;
    const copy = by.get(across) ?? copier(across, width, height);
    by.set(across, copy);
    return copy(stroke);
  });
}

/** How far what a brush paints may stray from its line, in its sizes: scattered, grown. */
const STRAYS = 3;

/**
 * A stroke on a picture that repeats: itself, and what of it goes over an
 * edge once more from the other side, each a stroke of its own. Strokes
 * that show nowhere on the picture aren't there.
 */
export function tiledStrokes(
  { symmetry: _tile, ...stroke }: Stroke,
  width: number,
  height: number,
): Stroke[] {
  const reach = ((STRAYS * stroke.size) / 100) * Math.min(width, height);
  const [rx, ry] = [reach / width, reach / height];
  const shows = ({ points }: Stroke) => {
    const along = (from: 0 | 1) => points.filter((_, i) => i % 2 === from);
    const [xs, ys] = [along(0), along(1)];
    const over = (values: number[], r: number) => {
      const [least, most] = values.reduce(
        ([a, b], value) => [Math.min(a, value), Math.max(b, value)],
        [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
      );
      return most + r > 0 && least - r < 1;
    };
    return over(xs, rx) && over(ys, ry);
  };
  return copier(
    { kind: 'tile', x: 0, y: 0, angle: 0, segments: 2, size: 1 },
    width,
    height,
  )(stroke).filter(shows);
}

/** What copies a stroke across a symmetry on a picture. */
function copier(
  symmetry: Symmetry,
  width: number,
  height: number,
): (stroke: Stroke) => Stroke[] {
  const copies = copiesOf(symmetry);
  const cx = symmetry.x * width;
  const cy = symmetry.y * height;
  const curves = curveMirrors(symmetry, cx, cy, Math.min(width, height));
  const maps = copies.map((copy) => {
    if ('curve' in copy || 'across' in copy) return [1, 0, 0, 1];
    if ('turn' in copy) {
      const t = (copy.turn * Math.PI) / 180;
      return [Math.cos(t), -Math.sin(t), Math.sin(t), Math.cos(t)];
    }
    const t = (2 * copy.mirror * Math.PI) / 180;
    return [Math.cos(t), Math.sin(t), Math.sin(t), -Math.cos(t)];
  });
  return (stroke) =>
    copies.map((copy, index) => {
      if (index === 0 && 'turn' in copy && copy.turn === 0) return stroke;
      if ('across' in copy) {
        const { across, down } = copy;
        return across || down
          ? {
              ...stroke,
              points: stroke.points.map(
                (at, i) => at + (i % 2 ? down : across),
              ),
            }
          : stroke;
      }
      if ('curve' in copy) {
        const points = stroke.points.slice();
        let way = 0;
        for (let i = 0; i + 1 < points.length; i += 2) {
          const [x, y, along] = curves[copy.curve](
            points[i] * width,
            points[i + 1] * height,
          );
          if (i === 0) way = along;
          points[i] = x / width;
          points[i + 1] = y / height;
        }
        return {
          ...stroke,
          points,
          ...(stroke.brush
            ? { brush: brushOf(stroke.brush, { mirror: way }) }
            : {}),
        };
      }
      const [a, b, c, d] = maps[index];
      const points = stroke.points.slice();
      for (let i = 0; i + 1 < points.length; i += 2) {
        const dx = points[i] * width - cx;
        const dy = points[i + 1] * height - cy;
        points[i] = (cx + a * dx + b * dy) / width;
        points[i + 1] = (cy + c * dx + d * dy) / height;
      }
      const tilt = stroke.tilt?.slice();
      for (let i = 0; tilt && i + 1 < tilt.length; i += 2) {
        const [x, y] = [tilt[i], tilt[i + 1]];
        tilt[i] = a * x + b * y;
        tilt[i + 1] = c * x + d * y;
      }
      return {
        ...stroke,
        points,
        ...(tilt ? { tilt } : {}),
        ...(stroke.brush ? { brush: brushOf(stroke.brush, copy) } : {}),
      };
    });
}

/** How finely a curve is told, per turn or wave. */
const STEPS = 48;

/**
 * Where a symmetry's axes, spokes or curves run on a `width` × `height`
 * picture, each a line of points in its pixels, past its edges: to show
 * them on it.
 */
export function symmetryLines(
  symmetry: Symmetry,
  width: number,
  height: number,
): [number, number][][] {
  const { kind, x, y, angle, segments, size } = symmetry;
  const [cx, cy] = [x * width, y * height];
  const short = Math.min(width, height);
  const scale = Math.max(1, size * short);
  // From its middle to past the farthest corner.
  const far = Math.max(
    ...[0, width].flatMap((px) =>
      [0, height].map((py) => Math.hypot(px - cx, py - cy)),
    ),
  );
  const turned = (degrees: number) => {
    const t = (degrees * Math.PI) / 180;
    const [cos, sin] = [Math.cos(t), Math.sin(t)];
    return (u: number, v: number): [number, number] => [
      cx + cos * u - sin * v,
      cy + sin * u + cos * v,
    ];
  };
  const axis = (degrees: number, aside = 0) => {
    const at = turned(degrees);
    return [at(-far, aside), at(far, aside)];
  };
  const n = Math.min(MAX_SEGMENTS, Math.max(MIN_SEGMENTS, segments));
  switch (kind) {
    case 'vertical':
      return [axis(90 + angle)];
    case 'horizontal':
      return [axis(angle)];
    case 'dual':
      return [axis(90 + angle), axis(angle)];
    case 'diagonal':
      return [axis(angle - 45)];
    case 'parallel':
      return [axis(90 + angle, scale / 2), axis(90 + angle, -scale / 2)];
    case 'mandala':
      return Array.from({ length: n }, (_, k) =>
        axis(90 + angle + (k * 180) / n),
      );
    case 'radial':
      return Array.from({ length: n }, (_, k) => [
        [cx, cy],
        turned(angle - 90 + (k * 360) / n)(far, 0),
      ]);
    case 'circle': {
      const at = turned(angle);
      return [
        Array.from({ length: 2 * STEPS + 1 }, (_, i) => {
          const t = (Math.PI * i) / STEPS;
          return at(scale * Math.cos(t), scale * Math.sin(t));
        }),
      ];
    }
    case 'wavy': {
      const at = turned(90 + angle);
      const waves = Math.ceil(far / scale);
      return [
        Array.from({ length: 2 * waves * STEPS + 1 }, (_, i) => {
          const u = (i / STEPS - waves) * scale;
          return at(u, (scale / 4) * Math.sin((2 * Math.PI * u) / scale));
        }),
      ];
    }
    case 'spiral': {
      const at = turned(angle);
      const b = scale / (2 * Math.PI);
      const turns = Math.ceil(far / scale);
      return [
        Array.from({ length: turns * STEPS + 1 }, (_, i) => {
          const q = (2 * Math.PI * i) / STEPS;
          return at(b * q * Math.cos(q), b * q * Math.sin(q));
        }),
      ];
    }
    default:
      return [];
  }
}
