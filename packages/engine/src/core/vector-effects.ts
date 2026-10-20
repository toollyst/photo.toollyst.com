import { seededRandom } from '../render/random';
import {
  type Affine,
  affinePoint,
  multiplyAffine,
  rotateAffine,
  scaleAffine,
  translateAffine,
} from './affine';
import { type Cubic, cubicAt, reverseSubpath, segmentOf } from './path-edit';
import { polylineOf } from './path-walk';
import { between, heading, lengthTable, tAt } from './stroke-outline';
import { LINE_JOINS } from './stroke-style';
import {
  bendPath,
  mapPath,
  type PathData,
  type PathPoint,
  type PathXY,
  pathExtent,
  type Subpath,
} from './vector-path';

/*
 * Illustrator's live effects on a vector outline (Effect › Path › Offset
 * Path, Effect › Distort & Transform: Roughen, Zig Zag, Pucker & Bloat,
 * Twist, Transform, and Stylize › Round Corners): each a pure map from an
 * outline to outlines, applied in order when a shape or path is drawn, so
 * the canvas, SVG, PDF and Outline stroke all draw the same. The outline
 * comes in units of 1% of the picture's shorter side, the effects' lengths
 * are in the same units: a preview and the full size give the same shape.
 * Transform with copies is the one that makes more than one piece; each
 * piece is filled and outlined on its own, as Illustrator's copies are.
 *
 * Offset Path, Roughen and Zig Zag work on the outline followed as short
 * straight steps (curves sampled into polylines, see `flatten`); Offset
 * Path's result is straight steps too, its round joins arcs sampled finely.
 * Pucker & Bloat, Twist, Round Corners and Transform keep curves curves.
 */

export const VECTOR_EFFECT_TYPES = [
  'offset',
  'roughen',
  'zigzag',
  'pucker',
  'twist',
  'round',
  'transform',
] as const;
export type VectorEffectType = (typeof VECTOR_EFFECT_TYPES)[number];

/** Points an effect makes: curves through them, or corners. */
export const EFFECT_POINTS = ['smooth', 'corner'] as const;
export type EffectPoints = (typeof EFFECT_POINTS)[number];

type Shown = {
  /** Left off the drawing, kept in the list (Illustrator's eye). */
  hidden?: boolean;
};

/** Offset Path: grown (`amount` > 0) or shrunk all round, its corners `join`. */
export type OffsetEffect = Shown & {
  type: 'offset';
  amount: number;
  join: (typeof LINE_JOINS)[number];
  miterLimit: number;
};

/** Roughen: points `detail` per 10 units moved up to `size` at random (`seed`). */
export type RoughenEffect = Shown & {
  type: 'roughen';
  size: number;
  detail: number;
  points: EffectPoints;
  seed: number;
};

/** Zig Zag: `ridges` points along each segment, every other one `size` out. */
export type ZigzagEffect = Shown & {
  type: 'zigzag';
  size: number;
  ridges: number;
  points: EffectPoints;
};

/** Pucker & Bloat: −100 (puckered: the segments drawn in) to 100 (bloated). */
export type PuckerEffect = Shown & { type: 'pucker'; amount: number };

/** Twist: turned `angle` degrees at the middle, less toward the edge. */
export type TwistEffect = Shown & { type: 'twist'; angle: number };

/** How a corner is cut: Illustrator's corner widget kinds. */
export const CORNER_KINDS = ['round', 'inverted', 'chamfer'] as const;
export type CornerKind = (typeof CORNER_KINDS)[number];

/**
 * Round Corners, and Illustrator's live corners: every corner (or those
 * numbered in `at`, 1 the first point drawn) rounded with `radius`, cut
 * round the other way (`inverted`, about the corner) or cut straight
 * (`chamfer`).
 */
export type RoundEffect = Shown & {
  type: 'round';
  radius: number;
  corner: CornerKind;
  at: number[];
};

/**
 * Transform: scaled (%), flipped, turned (degrees, about the middle) and
 * moved; with `copies`, the outline kept and that many copies, each
 * transformed once more than the one before.
 */
export type TransformEffect = Shown & {
  type: 'transform';
  scaleX: number;
  scaleY: number;
  moveX: number;
  moveY: number;
  rotate: number;
  copies: number;
  flipX: boolean;
  flipY: boolean;
};

export type VectorEffect =
  | OffsetEffect
  | RoughenEffect
  | ZigzagEffect
  | PuckerEffect
  | TwistEffect
  | RoundEffect
  | TransformEffect;

/** One value of an effect: a number in a range, a choice, or a switch. */
export type EffectField =
  | {
      kind: 'number';
      min: number;
      max: number;
      default: number;
      /** Whole numbers only. */
      whole?: boolean;
      /** A length: in units of 1% of the picture's shorter side. */
      length?: boolean;
      /** A density: per 10 such units. */
      density?: boolean;
      about: string;
    }
  | {
      kind: 'choice';
      options: readonly string[];
      default: string;
      about: string;
    }
  | { kind: 'switch'; default: boolean; about: string }
  | {
      kind: 'list';
      /** Whole numbers from 1, at most this many. */
      most: number;
      about: string;
    };

const length = (min: number, max: number, value: number, about: string) =>
  ({
    kind: 'number',
    min,
    max,
    default: value,
    length: true,
    about,
  }) as const;

/**
 * Every effect's values with their ranges and defaults, as stored (lengths
 * in % of the picture's shorter side). Checks (`normalizeEffects`), the
 * agent's schema and canvas resizes (`scaleEffects`) all read it.
 */
export const EFFECT_FIELDS: Record<
  VectorEffectType,
  Record<string, EffectField>
> = {
  offset: {
    amount: length(-25, 25, 1, 'How far it grows; below 0 it shrinks.'),
    join: {
      kind: 'choice',
      options: LINE_JOINS,
      default: 'miter',
      about: 'Its corners.',
    },
    miterLimit: {
      kind: 'number',
      min: 1,
      max: 500,
      default: 4,
      about: 'How far a sharp corner reaches, in offsets.',
    },
  },
  roughen: {
    size: length(0, 25, 1, 'How far points move.'),
    detail: {
      kind: 'number',
      min: 0,
      max: 100,
      default: 10,
      whole: true,
      density: true,
      about: 'Points added along each 10% of the shorter side.',
    },
    points: {
      kind: 'choice',
      options: EFFECT_POINTS,
      default: 'smooth',
      about: 'Curves through the points, or corners.',
    },
    seed: {
      kind: 'number',
      min: 0,
      max: 9999,
      default: 0,
      whole: true,
      about: 'Another number, other random moves.',
    },
  },
  zigzag: {
    size: length(0, 25, 1, 'How far the ridges reach.'),
    ridges: {
      kind: 'number',
      min: 0,
      max: 100,
      default: 4,
      whole: true,
      about: 'Ridges along each segment.',
    },
    points: {
      kind: 'choice',
      options: EFFECT_POINTS,
      default: 'smooth',
      about: 'Waves, or sharp zig zags.',
    },
  },
  pucker: {
    amount: {
      kind: 'number',
      min: -100,
      max: 100,
      default: 25,
      about: 'Below 0 puckers (segments drawn in), above 0 bloats.',
    },
  },
  twist: {
    angle: {
      kind: 'number',
      min: -3600,
      max: 3600,
      default: 45,
      about: 'Degrees turned at the middle.',
    },
  },
  round: {
    radius: length(0, 25, 1, 'The corners’ radius.'),
    corner: {
      kind: 'choice',
      options: CORNER_KINDS,
      default: 'round',
      about: 'Round, round the other way (inverted) or cut straight (chamfer).',
    },
    at: {
      kind: 'list',
      most: 64,
      about: 'Which corners, 1 the first point drawn; [] every corner.',
    },
  },
  transform: {
    scaleX: {
      kind: 'number',
      min: 0,
      max: 1000,
      default: 100,
      about: 'Width, %.',
    },
    scaleY: {
      kind: 'number',
      min: 0,
      max: 1000,
      default: 100,
      about: 'Height, %.',
    },
    moveX: length(-100, 100, 0, 'Moved across.'),
    moveY: length(-100, 100, 0, 'Moved down.'),
    rotate: {
      kind: 'number',
      min: -360,
      max: 360,
      default: 0,
      about: 'Turned clockwise, degrees.',
    },
    copies: {
      kind: 'number',
      min: 0,
      max: 50,
      default: 0,
      whole: true,
      about: 'Copies, each transformed once more.',
    },
    flipX: { kind: 'switch', default: false, about: 'Mirrored left to right.' },
    flipY: { kind: 'switch', default: false, about: 'Mirrored top to bottom.' },
  },
};

/** How many effects one outline takes. */
export const MAX_EFFECTS = 16;

const limit = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));
const round2 = (n: number) => Math.round(n * 100) / 100;

/** One stored or given effect made valid; null when it is not one. */
function normalizeEffect(raw: unknown): VectorEffect | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const given = raw as Record<string, unknown>;
  const type = given.type as VectorEffectType;
  const fields = EFFECT_FIELDS[type];
  if (!VECTOR_EFFECT_TYPES.includes(type) || !fields) return null;
  const effect: Record<string, unknown> = { type };
  for (const [key, field] of Object.entries(fields)) {
    const value = given[key];
    if (field.kind === 'number') {
      const n = typeof value === 'number' ? value : Number(value);
      effect[key] = Number.isFinite(n)
        ? field.whole
          ? Math.round(limit(n, field.min, field.max))
          : round2(limit(n, field.min, field.max))
        : field.default;
    } else if (field.kind === 'choice') {
      effect[key] = field.options.includes(value as string)
        ? value
        : field.default;
    } else if (field.kind === 'list') {
      effect[key] = Array.isArray(value)
        ? [
            ...new Set(
              value
                .filter((n) => Number.isInteger(n) && n >= 1 && n <= 9999)
                .map(Number),
            ),
          ]
            .sort((a, b) => a - b)
            .slice(0, field.most)
        : [];
    } else {
      effect[key] = typeof value === 'boolean' ? value : field.default;
    }
  }
  if (given.hidden === true) effect.hidden = true;
  return effect as VectorEffect;
}

/** A stored or given list of effects made valid, in order. */
export function normalizeEffects(value: readonly unknown[]): VectorEffect[] {
  return value
    .slice(0, MAX_EFFECTS)
    .map(normalizeEffect)
    .filter((effect): effect is VectorEffect => effect !== null);
}

/** The effects that draw: valid, shown, and changing something. */
export function activeEffects(value: unknown): VectorEffect[] {
  if (!Array.isArray(value)) return [];
  return normalizeEffects(value).filter(
    (effect) => !effect.hidden && !isNoEffect(effect),
  );
}

/** Whether an effect leaves the outline as it is. */
function isNoEffect(effect: VectorEffect): boolean {
  switch (effect.type) {
    case 'offset':
      return effect.amount === 0;
    case 'roughen':
    case 'zigzag':
      return effect.size === 0;
    case 'pucker':
      return effect.amount === 0;
    case 'twist':
      return effect.angle === 0;
    case 'round':
      return effect.radius === 0;
    case 'transform':
      return (
        effect.scaleX === 100 &&
        effect.scaleY === 100 &&
        !effect.moveX &&
        !effect.moveY &&
        !effect.rotate &&
        !effect.flipX &&
        !effect.flipY &&
        !effect.copies
      );
  }
}

/**
 * Effects after the picture's shorter side changes and lengths in % of it
 * are `scale` times what they were (so they keep their pixels): lengths
 * scaled, densities the other way.
 */
export function scaleEffects(value: unknown, scale: number): VectorEffect[] {
  if (!Array.isArray(value)) return [];
  return normalizeEffects(
    normalizeEffects(value).map((effect) => {
      const scaled: Record<string, unknown> = { ...effect };
      for (const [key, field] of Object.entries(EFFECT_FIELDS[effect.type])) {
        if (field.kind !== 'number') continue;
        const n = scaled[key] as number;
        if (field.length) scaled[key] = n * scale;
        else if (field.density && scale > 0) scaled[key] = n / scale;
      }
      return scaled;
    }),
  );
}

/* ---------- Geometry helpers ---------- */

type XY = PathXY;
const EPSILON = 1e-9;
const sub = (a: XY, b: XY): XY => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: XY, b: XY): XY => ({ x: a.x + b.x, y: a.y + b.y });
const times = (a: XY, k: number): XY => ({ x: a.x * k, y: a.y * k });
const cross = (a: XY, b: XY) => a.x * b.y - a.y * b.x;
const dot = (a: XY, b: XY) => a.x * b.x + a.y * b.y;
const size = (a: XY) => Math.hypot(a.x, a.y);
const lerp = (a: XY, b: XY, t: number): XY => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
/** A quarter turn to the left of a way. */
const left = (a: XY): XY => ({ x: -a.y, y: a.x });
const xy = ({ x, y }: XY): XY => ({ x, y });

/** The middle of a path's extent (its points and handles). */
function middleOf(pieces: readonly PathData[]): XY | null {
  const all = pieces.flat().filter((subpath) => subpath.points.length);
  if (!all.length) return null;
  const box = pathExtent(all);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * How finely a path is followed as straight steps: about 2 000 steps along
 * all of it, never coarser than 0.05 units (a twentieth of a percent).
 */
function stepFor(path: PathData): number {
  let reach = 0;
  for (const subpath of path) {
    const count = subpath.closed
      ? subpath.points.length
      : subpath.points.length - 1;
    for (let i = 0; i < count; i++) {
      const curve = segmentOf(subpath, i);
      if (!curve) continue;
      reach +=
        size(sub(curve[1], curve[0])) +
        size(sub(curve[2], curve[1])) +
        size(sub(curve[3], curve[2]));
    }
  }
  return Math.max(0.05, reach / 2000);
}

/**
 * A subpath as straight steps of about `step` units along its curves (a
 * polyline, `polylineOf`'s, sampled finer), without the closing point of a
 * closed one. Null when it has no length.
 */
function flatten(subpath: Subpath, step: number): XY[] | null {
  // polylineOf steps about two units: scaled up so its steps are `step`.
  const k = 2 / step;
  const line = polylineOf(subpath, (point) => ({
    x: point.x * k,
    y: point.y * k,
  }));
  if (!line) return null;
  const points = line.xs.map((x, i) => ({ x: x / k, y: line.ys[i] / k }));
  if (subpath.closed && points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (size(sub(first, last)) < 1e-9 * (1 + size(first))) points.pop();
  }
  return points.length > 1 ? points : null;
}

/** The segments of a subpath as cubics, and whether each is straight. */
function segmentsOf(subpath: Subpath): { curve: Cubic; straight: boolean }[] {
  const { points, closed } = subpath;
  const count =
    points.length < 2 ? 0 : closed ? points.length : points.length - 1;
  const out: { curve: Cubic; straight: boolean }[] = [];
  for (let i = 0; i < count; i++) {
    const curve = segmentOf(subpath, i);
    const from = points[i];
    const to = points[(i + 1) % points.length];
    if (curve) out.push({ curve, straight: !from.out && !to.in });
  }
  return out;
}

/** Points with handles through them as a smooth curve (Catmull-Rom). */
function smoothThrough(points: readonly XY[], closed: boolean): Subpath {
  const n = points.length;
  const at = (i: number) =>
    closed ? points[(i + n) % n] : points[limit(i, 0, n - 1)];
  return {
    closed,
    points: points.map((point, i) => {
      const way = times(sub(at(i + 1), at(i - 1)), 1 / 6);
      return { ...xy(point), in: sub(point, way), out: add(point, way) };
    }),
  };
}

/**
 * Points along a subpath: each anchor, then `count(length)` more spaced
 * evenly along each segment (by length), each with the way to its left
 * there (a unit; at an anchor, between the ways in and out).
 */
function pointsAlong(
  subpath: Subpath,
  count: (length: number) => number,
): { at: XY; normal: XY }[] {
  const segments = segmentsOf(subpath);
  if (!segments.length) return [];
  const { closed } = subpath;
  const headingOf = (curve: Cubic, t: number) =>
    heading(curve, t) ?? { x: 1, y: 0 };
  const out: { at: XY; normal: XY }[] = [];
  const anchorNormal = (index: number) => {
    const before = closed
      ? segments[(index - 1 + segments.length) % segments.length]
      : segments[index - 1];
    const after = segments[index];
    const ways = [
      ...(before ? [headingOf(before.curve, 1)] : []),
      ...(after ? [headingOf(after.curve, 0)] : []),
    ];
    const sum = ways.reduce(add, { x: 0, y: 0 });
    const unit = size(sum) > EPSILON ? times(sum, 1 / size(sum)) : ways[0];
    return left(unit ?? { x: 1, y: 0 });
  };
  segments.forEach(({ curve }, index) => {
    out.push({ at: xy(curve[0]), normal: anchorNormal(index) });
    const table = lengthTable(curve);
    const total = table[table.length - 1];
    const extra = Math.max(0, count(total));
    for (let k = 1; k <= extra; k++) {
      const t = tAt(table, (total * k) / (extra + 1));
      out.push({ at: cubicAt(curve, t), normal: left(headingOf(curve, t)) });
    }
  });
  if (!closed) {
    const last = segments[segments.length - 1];
    out.push({ at: xy(last.curve[3]), normal: anchorNormal(segments.length) });
  }
  return out;
}

const subpathOf = (points: readonly XY[], closed: boolean, smooth: boolean) =>
  smooth ? smoothThrough(points, closed) : { closed, points: points.map(xy) };

/* ---------- Roughen and Zig Zag ---------- */

function roughen(path: PathData, effect: RoughenEffect): PathData {
  const random = seededRandom(effect.seed * 7919 + 1);
  const jitter = () => (random() * 2 - 1) * effect.size;
  return path.map((subpath) => {
    const along = pointsAlong(subpath, (length) =>
      Math.round((length * effect.detail) / 10),
    );
    if (along.length < 2) return subpath;
    const moved = along.map(({ at }) => ({
      x: at.x + jitter(),
      y: at.y + jitter(),
    }));
    return subpathOf(moved, subpath.closed, effect.points === 'smooth');
  });
}

function zigzag(path: PathData, effect: ZigzagEffect): PathData {
  return path.map((subpath) => {
    const along = pointsAlong(subpath, () => effect.ridges);
    if (along.length < 2) return subpath;
    const moved = along.map(({ at, normal }, index) =>
      add(at, times(normal, index % 2 ? -effect.size : effect.size)),
    );
    return subpathOf(moved, subpath.closed, effect.points === 'smooth');
  });
}

/* ---------- Pucker & Bloat, Twist ---------- */

/**
 * Each segment's handles pushed away from the middle (bloat) or pulled
 * toward it (pucker), the anchors where they are: a straight segment
 * curves out or in.
 */
function pucker(path: PathData, amount: number, middle: XY): PathData {
  const k = amount / 100;
  const push = (handle: XY) => add(handle, times(sub(handle, middle), k));
  return path.map((subpath) => {
    const segments = segmentsOf(subpath);
    if (!segments.length) return subpath;
    const points: PathPoint[] = subpath.points.map(({ x, y }) => ({ x, y }));
    segments.forEach(({ curve }, index) => {
      const [p0, c1, c2, p3] = curve;
      const straight = segments[index].straight;
      const h1 = straight ? lerp(p0, p3, 1 / 3) : c1;
      const h2 = straight ? lerp(p0, p3, 2 / 3) : c2;
      points[index].out = push(h1);
      points[(index + 1) % points.length].in = push(h2);
    });
    return { closed: subpath.closed, points };
  });
}

/** Turned about the middle by `angle` there, less with distance, none at the far edge. */
function twist(path: PathData, angle: number, middle: XY): PathData {
  let reach = 0;
  for (const subpath of path) {
    for (const point of flatten(subpath, stepFor(path)) ?? []) {
      reach = Math.max(reach, size(sub(point, middle)));
    }
  }
  if (reach < EPSILON) return path;
  const radians = (angle * Math.PI) / 180;
  const map = (point: XY): XY => {
    const away = sub(point, middle);
    const turn = radians * Math.max(0, 1 - size(away) / reach);
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    return {
      x: middle.x + away.x * cos - away.y * sin,
      y: middle.y + away.x * sin + away.y * cos,
    };
  };
  return bendPath(path, map, reach / 24);
}

/* ---------- Round Corners ---------- */

/** Whether a turn is a corner: the ways in and out differ by more than a degree. */
const CORNER = Math.cos(Math.PI / 180);

/** Cubics end to end (each starting where the one before ends) as a subpath. */
function fromCubics(
  cubics: readonly { curve: Cubic; straight: boolean }[],
  closed: boolean,
): Subpath {
  const points: PathPoint[] = [];
  for (const { curve, straight } of cubics) {
    if (!points.length) points.push(xy(curve[0]));
    const from = points[points.length - 1];
    if (!straight) from.out = xy(curve[1]);
    const to: PathPoint = xy(curve[3]);
    if (!straight) to.in = xy(curve[2]);
    points.push(to);
  }
  if (closed && points.length > 1) {
    // The last point is the first again.
    const last = points.pop() as PathPoint;
    if (last.in) points[0].in = last.in;
  }
  return { closed, points };
}

/**
 * Every corner (or those numbered in `at`, counted from 1 through the
 * outline's parts) cut back along its two segments and joined by a
 * circular arc of `radius` (a cubic), the cut at most half of either
 * segment, as Illustrator's Round Corners and live corners: an inverted
 * corner is an arc about the corner `radius` out, a chamfer a straight
 * cut. Smooth points and the ends of an open outline stay.
 */
function roundCorners(
  path: PathData,
  radius: number,
  kind: CornerKind = 'round',
  at: readonly number[] = [],
): PathData {
  const chosen = new Set(at);
  let counted = 0;
  return path.map((subpath) => {
    const first = counted;
    counted += subpath.points.length;
    const picked = (i: number) => !chosen.size || chosen.has(first + i + 1);
    const segments = segmentsOf(subpath);
    const n = segments.length;
    if (!n) return subpath;
    const { closed } = subpath;
    const tables = segments.map(({ curve }) => lengthTable(curve));
    const lengths = tables.map((table) => table[table.length - 1]);
    // At the anchor starting segment i: how far it is cut back either way.
    const cuts = segments.map((_, i) => {
      const before = closed ? (i - 1 + n) % n : i - 1;
      if (before < 0) return 0;
      const into = heading(segments[before].curve, 1);
      const out = heading(segments[i].curve, 0);
      if (!picked(i) || !into || !out || dot(into, out) > CORNER) return 0;
      const turn = Math.acos(limit(dot(into, out), -1, 1));
      // Turning right back: no arc fits.
      if (turn > Math.PI - 1e-3) return 0;
      return Math.min(
        kind === 'inverted' ? radius : radius * Math.tan(turn / 2),
        lengths[before] / 2,
        lengths[i] / 2,
      );
    });
    const parts = segments.map(({ curve, straight }, i) => {
      const end = closed || i + 1 < n ? cuts[(i + 1) % n] : 0;
      const ta = cuts[i] ? tAt(tables[i], cuts[i]) : 0;
      const tb = end ? tAt(tables[i], lengths[i] - end) : 1;
      return { curve: between(curve, ta, tb), straight, ta, tb };
    });
    const cubics: { curve: Cubic; straight: boolean }[] = [];
    /**
     * The arc from the cut end of part `a` to the cut start of part `b`,
     * cut back `distance`: tangent to the outline where it was cut.
     */
    const arc = (a: number, b: number, distance: number): Cubic => {
      const from = parts[a];
      const to = parts[b];
      const into = heading(segments[a].curve, from.tb) ?? { x: 0, y: 0 };
      const out = heading(segments[b].curve, to.ta) ?? { x: 0, y: 0 };
      const start = from.curve[3];
      const end = to.curve[0];
      if (kind === 'chamfer') {
        return [start, start, end, end];
      }
      if (kind === 'inverted') {
        // About the corner, bowing in: its tangents across the cuts.
        const corner = segments[b].curve[0];
        const spread = Math.acos(
          limit(
            dot(sub(start, corner), sub(end, corner)) / distance ** 2,
            -1,
            1,
          ),
        );
        const k = (4 / 3) * Math.tan(spread / 4) * distance;
        const across = (p: XY): XY => {
          const r = sub(p, corner);
          const t = { x: -r.y / distance, y: r.x / distance };
          return dot(t, sub(end, start)) >= 0 ? t : times(t, -1);
        };
        return [
          start,
          add(start, times(across(start), k)),
          sub(end, times(across(end), k)),
          end,
        ];
      }
      const turn = Math.acos(limit(dot(into, out), -1, 1));
      const r = distance / Math.tan(turn / 2);
      const k = (4 / 3) * Math.tan(turn / 4) * r;
      return [start, add(start, times(into, k)), sub(end, times(out, k)), end];
    };
    parts.forEach((part, i) => {
      if (i > 0 && cuts[i]) {
        cubics.push({
          curve: arc(i - 1, i, cuts[i]),
          straight: kind === 'chamfer',
        });
      }
      // A segment cut back to nothing (two corners meeting) is left out.
      if (part.tb - part.ta > 1e-9) cubics.push(part);
    });
    if (closed && cuts[0]) {
      cubics.push({
        curve: arc(n - 1, 0, cuts[0]),
        straight: kind === 'chamfer',
      });
    }
    return fromCubics(cubics, closed);
  });
}

/* ---------- Transform ---------- */

/** The transform's map about `middle`: scaled, flipped, turned, then moved. */
function transformMap(effect: TransformEffect, middle: XY): Affine {
  const sx = (effect.scaleX / 100) * (effect.flipX ? -1 : 1);
  const sy = (effect.scaleY / 100) * (effect.flipY ? -1 : 1);
  const about = multiplyAffine(
    rotateAffine(effect.rotate),
    scaleAffine(sx, sy),
  );
  return multiplyAffine(
    translateAffine(middle.x + effect.moveX, middle.y + effect.moveY),
    multiplyAffine(about, translateAffine(-middle.x, -middle.y)),
  );
}

/** A path through an affine map, wound the same way when it mirrors. */
function mapped(path: PathData, map: Affine): PathData {
  const moved = mapPath(path, (point) => affinePoint(map, point));
  const mirrors = map[0] * map[3] - map[1] * map[2] < 0;
  return mirrors ? moved.map(reverseSubpath) : moved;
}

function transform(
  pieces: readonly PathData[],
  effect: TransformEffect,
): PathData[] {
  const middle = middleOf(pieces);
  if (!middle) return [...pieces];
  const map = transformMap(effect, middle);
  if (!effect.copies) return pieces.map((piece) => mapped(piece, map));
  const out: PathData[] = [];
  for (const piece of pieces) {
    let copy = piece;
    out.push(copy);
    for (let i = 0; i < effect.copies; i++) {
      copy = mapped(copy, map);
      out.push(copy);
    }
  }
  return out;
}

/* ---------- Offset Path ---------- */

/** Arcs are followed in steps of this angle (about a 1/800 of the radius off). */
const ARC_STEP = Math.PI / 32;

/** Points on an arc about `centre` from `centre + from`, turning `sweep` radians. */
function arcPoints(centre: XY, from: XY, sweep: number): XY[] {
  const steps = Math.max(1, Math.ceil(Math.abs(sweep) / ARC_STEP));
  const out: XY[] = [];
  for (let k = 1; k <= steps; k++) {
    const angle = (sweep * k) / steps;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    out.push({
      x: centre.x + from.x * cos - from.y * sin,
      y: centre.y + from.x * sin + from.y * cos,
    });
  }
  return out;
}

/** A raw offset point; `edge` when the step from it runs along an offset edge. */
type Raw = { at: XY; edge: boolean };

/**
 * One side of a polyline offset by `h` to its left (below 0, its right),
 * its corners joined on the outside of a turn (`join`) and run through the
 * point itself on the inside (a loop the cleanup takes away), as Clipper
 * does. A closed one goes all round.
 */
function offsetSide(
  points: readonly XY[],
  closed: boolean,
  h: number,
  join: OffsetEffect['join'],
  miterLimit: number,
): Raw[] {
  const n = points.length;
  const edges = closed ? n : n - 1;
  const ways: XY[] = [];
  for (let i = 0; i < edges; i++) {
    const way = sub(points[(i + 1) % n], points[i]);
    ways.push(times(way, 1 / size(way)));
  }
  const offsets = ways.map((way) => times(left(way), h));
  const out: Raw[] = [];
  for (let i = 0; i < edges; i++) {
    const a = points[i];
    const o = offsets[i];
    if (closed || i > 0) {
      const before = (i - 1 + edges) % edges;
      const o0 = offsets[before];
      const turn = cross(ways[before], ways[i]);
      const straight = Math.abs(turn) < 1e-12 && dot(ways[before], ways[i]) > 0;
      if (!straight && turn * h < 0) {
        // The outside of the turn: a gap to join.
        if (join === 'round') {
          const sweep = Math.atan2(cross(o0, o), dot(o0, o));
          for (const at of arcPoints(a, o0, sweep).slice(0, -1)) {
            out.push({ at, edge: false });
          }
        } else if (join === 'miter') {
          const bisector = add(o0, o);
          // cos of half the turn: the miter reaches 1 / that offsets out.
          const half = size(bisector) / (2 * Math.abs(h));
          if (half > EPSILON && 1 / half <= miterLimit) {
            out.push({
              at: add(a, times(bisector, 1 / (2 * half * half))),
              edge: false,
            });
          }
        }
      } else if (!straight) {
        // The inside of the turn: through the point itself.
        out.push({ at: xy(a), edge: false });
      }
    }
    out.push({ at: add(a, o), edge: true });
    out.push({ at: add(points[(i + 1) % n], o), edge: false });
  }
  return out;
}

/** An open polyline's offset all round it: both sides, round or flat ends. */
function offsetAround(
  points: readonly XY[],
  h: number,
  effect: OffsetEffect,
): Raw[] {
  const back = [...points].reverse();
  const end = (line: readonly XY[]): Raw[] => {
    if (effect.join !== 'round') return [];
    const tip = line[line.length - 1];
    const way = sub(tip, line[line.length - 2]);
    const o = times(left(way), h / size(way));
    return arcPoints(tip, o, -Math.PI)
      .slice(0, -1)
      .map((at) => ({ at, edge: false }));
  };
  return [
    ...offsetSide(points, false, h, effect.join, effect.miterLimit),
    ...end(points),
    ...offsetSide(back, false, h, effect.join, effect.miterLimit),
    ...end(back),
  ];
}

/** How many times the closed polylines wind round a point. */
function windingAt(rings: readonly XY[][], at: XY): number {
  let winding = 0;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      if (a.y <= at.y) {
        if (b.y > at.y && cross(sub(b, a), sub(at, a)) > 0) winding++;
      } else if (b.y <= at.y && cross(sub(b, a), sub(at, a)) < 0) {
        winding--;
      }
    }
  }
  return winding;
}

/** How far a point is from a segment. */
function distanceTo(at: XY, a: XY, b: XY): number {
  const ab = sub(b, a);
  const span = dot(ab, ab);
  const t = span > EPSILON ? limit(dot(sub(at, a), ab) / span, 0, 1) : 0;
  return size(sub(at, add(a, times(ab, t))));
}

type Node = {
  at: XY;
  /** The raw edge (numbered across the rings) it lies on. */
  edge: number;
  /** The node at the same crossing on the other strand; −1 for a point. */
  partner: number;
  next: number;
};

/**
 * Rings that cross themselves and each other untangled into loops that
 * only touch: arriving at a crossing, the walk goes on along the other
 * strand. Each step of a loop keeps the raw edge (numbered across the
 * rings) it runs along.
 */
function untangle(rings: readonly Raw[][]): { at: XY; edge: number }[][] {
  const starts: XY[] = [];
  const ends: XY[] = [];
  const ringOf: number[] = [];
  const firstOf: number[] = [];
  rings.forEach((ring, r) => {
    firstOf.push(starts.length);
    ring.forEach((point, i) => {
      starts.push(point.at);
      ends.push(ring[(i + 1) % ring.length].at);
      ringOf.push(r);
    });
  });
  const count = starts.length;
  const adjacent = (i: number, j: number) => {
    if (ringOf[i] !== ringOf[j]) return false;
    const length = rings[ringOf[i]].length;
    const apart = Math.abs(i - j);
    return apart <= 1 || apart === length - 1;
  };
  // Crossings, by sweeping the edges across in x.
  const order = Array.from({ length: count }, (_, i) => i).sort(
    (i, j) =>
      Math.min(starts[i].x, ends[i].x) - Math.min(starts[j].x, ends[j].x),
  );
  const cuts: { t: number; crossing: number }[][] = Array.from(
    { length: count },
    () => [],
  );
  const crossings: XY[] = [];
  let active: number[] = [];
  for (const i of order) {
    const minX = Math.min(starts[i].x, ends[i].x);
    active = active.filter((j) => Math.max(starts[j].x, ends[j].x) >= minX);
    const lowY = Math.min(starts[i].y, ends[i].y);
    const highY = Math.max(starts[i].y, ends[i].y);
    for (const j of active) {
      if (
        Math.max(starts[j].y, ends[j].y) < lowY ||
        Math.min(starts[j].y, ends[j].y) > highY ||
        adjacent(i, j)
      ) {
        continue;
      }
      const r = sub(ends[i], starts[i]);
      const s = sub(ends[j], starts[j]);
      const denominator = cross(r, s);
      if (Math.abs(denominator) < 1e-15) continue;
      const qp = sub(starts[j], starts[i]);
      const t = cross(qp, s) / denominator;
      const u = cross(qp, r) / denominator;
      if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
      const crossing = crossings.length;
      crossings.push(add(starts[i], times(r, t)));
      cuts[i].push({ t, crossing });
      cuts[j].push({ t: u, crossing });
    }
    active.push(i);
  }
  // Nodes in ring order: each point, then the crossings along its edge.
  const nodes: Node[] = [];
  const pairs: number[][] = crossings.map(() => []);
  rings.forEach((ring, r) => {
    const first = nodes.length;
    ring.forEach((point, i) => {
      const edge = firstOf[r] + i;
      nodes.push({ at: point.at, edge, partner: -1, next: -1 });
      for (const cut of cuts[edge].sort((a, b) => a.t - b.t)) {
        pairs[cut.crossing].push(nodes.length);
        nodes.push({
          at: crossings[cut.crossing],
          edge,
          partner: -1,
          next: -1,
        });
      }
    });
    for (let k = first; k < nodes.length; k++) {
      nodes[k].next = k + 1 < nodes.length ? k + 1 : first;
    }
  });
  for (const [a, b] of pairs) {
    if (a === undefined || b === undefined) continue;
    nodes[a].partner = b;
    nodes[b].partner = a;
  }
  const seen = new Uint8Array(nodes.length);
  const loops: { at: XY; edge: number }[][] = [];
  for (let start = 0; start < nodes.length; start++) {
    if (seen[start]) continue;
    const loop: { at: XY; edge: number }[] = [];
    let current = start;
    while (!seen[current]) {
      seen[current] = 1;
      const node = nodes[current];
      const strand = node.partner >= 0 ? nodes[node.partner] : node;
      loop.push({ at: node.at, edge: strand.edge });
      current = strand.next;
    }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

/** How many of a loop's offset edges are measured, at most. */
const VOTERS = 64;

/**
 * Offset Path on straight steps: each boundary of the filled area (by
 * `fillRule`; an open line is a band around it) moved `amount` out of it
 * (below 0, into it), the raw offsets untangled, and the loops kept whose
 * offset edges stay `amount` from every part of the outline (the others
 * are the swallowtails of tight turns, or offsets swallowed by others).
 */
function offset(
  path: PathData,
  effect: OffsetEffect,
  fillRule: 'nonzero' | 'evenodd',
): PathData {
  const d = effect.amount;
  const step = stepFor(path);
  const lines = path
    .map((subpath) => ({
      closed: subpath.closed,
      points: flatten(subpath, step),
    }))
    .filter((line): line is { closed: boolean; points: XY[] } => !!line.points);
  const rings = lines
    .filter((line) => line.closed && line.points.length > 2)
    .map((line) => line.points);
  const inside = (at: XY) => {
    const winding = windingAt(rings, at);
    return fillRule === 'evenodd' ? winding % 2 !== 0 : winding !== 0;
  };
  const raw: Raw[][] = [];
  const outline: [XY, XY][] = [];
  for (const line of lines) {
    const { points } = line;
    if (line.closed && points.length > 2) {
      // Which side is the inside: by the fill, just off its longest edge.
      const span = (k: number) =>
        size(sub(points[(k + 1) % points.length], points[k]));
      let longest = 0;
      for (let i = 1; i < points.length; i++) {
        if (span(i) > span(longest)) longest = i;
      }
      const a = points[longest];
      const b = points[(longest + 1) % points.length];
      const nudge = times(
        left(sub(b, a)),
        1e-4 / Math.max(EPSILON, span(longest)),
      );
      const middle = lerp(a, b, 0.5);
      const leftIn = inside(add(middle, nudge));
      // Not a boundary of the fill: filled on both sides, or on neither.
      if (leftIn === inside(sub(middle, nudge))) continue;
      points.forEach((point, i) => {
        outline.push([point, points[(i + 1) % points.length]]);
      });
      raw.push(
        offsetSide(
          points,
          true,
          leftIn ? -d : d,
          effect.join,
          effect.miterLimit,
        ),
      );
    } else {
      points.slice(1).forEach((point, i) => {
        outline.push([points[i], point]);
      });
      raw.push(offsetAround(points, Math.abs(d), effect));
    }
  }
  const alongEdge = raw.flat().map((point) => point.edge);
  const reach = Math.abs(d) * 0.999;
  const out: Subpath[] = [];
  for (const loop of untangle(raw)) {
    const voters: { middle: XY; length: number }[] = [];
    loop.forEach(({ at, edge }, i) => {
      if (!alongEdge[edge]) return;
      const to = loop[(i + 1) % loop.length].at;
      voters.push({ middle: lerp(at, to, 0.5), length: size(sub(to, at)) });
    });
    const every = Math.max(1, Math.floor(voters.length / VOTERS));
    let kept = 0;
    let total = 0;
    for (let i = 0; i < voters.length; i += every) {
      const { middle, length } = voters[i];
      // On the offset's edge: out of the fill when grown, in it when
      // shrunk, and nowhere nearer the outline than the amount.
      let good = inside(middle) === d < 0;
      for (const [a, b] of outline) {
        if (!good) break;
        if (distanceTo(middle, a, b) < reach) good = false;
      }
      total += length;
      if (good) kept += length;
    }
    if (total > 0 && kept * 2 > total) {
      out.push({ closed: true, points: loop.map(({ at }) => xy(at)) });
    }
  }
  return out;
}

/* ---------- The effects in order ---------- */

/** One piece through one effect that keeps it one piece. */
function reshaped(
  piece: PathData,
  effect: Exclude<VectorEffect, TransformEffect>,
  middle: XY,
  fillRule: 'nonzero' | 'evenodd',
): PathData {
  switch (effect.type) {
    case 'offset':
      return offset(piece, effect, fillRule);
    case 'roughen':
      return roughen(piece, effect);
    case 'zigzag':
      return zigzag(piece, effect);
    case 'pucker':
      return pucker(piece, effect.amount, middle);
    case 'twist':
      return twist(piece, effect.angle, middle);
    case 'round':
      return roundCorners(piece, effect.radius, effect.corner, effect.at);
  }
}

/**
 * An outline (units of 1% of the picture's shorter side) through the
 * effects in order: the pieces it makes, each drawn on its own (one,
 * unless Transform makes copies). `fillRule` says which side of a closed
 * outline Offset Path grows from.
 */
export function applyVectorEffects(
  path: PathData,
  effects: readonly VectorEffect[],
  fillRule: 'nonzero' | 'evenodd' = 'nonzero',
): PathData[] {
  let pieces: PathData[] = [path];
  for (const effect of effects) {
    if (effect.hidden || isNoEffect(effect)) continue;
    if (effect.type === 'transform') {
      pieces = transform(pieces, effect);
      continue;
    }
    const middle = middleOf(pieces);
    if (!middle) break;
    pieces = pieces
      .map((piece) => reshaped(piece, effect, middle, fillRule))
      .map((piece) => piece.filter((subpath) => subpath.points.length > 1))
      .filter((piece) => piece.length > 0);
  }
  return pieces;
}
