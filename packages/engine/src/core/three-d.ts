import type { PathData, PathXY } from './path/vector-path';
import { outlinesOf } from './solid/outline';
import { pillowOf, puff, riseAt } from './solid/pillow';

/*
 * Illustrator's Effect › 3D and Materials, as flat faces: an outline made a
 * plane turned in space, extruded to a depth (its front, back and sides),
 * revolved around an axis by its left edge, or inflated (puffed up from
 * its edge like a pillow, faceted cell by cell); turned by X, Y and Z (in
 * that order), seen in perspective (a field of view; none is flat), each
 * face lit by one light (diffuse, ambient and a highlight) toward a shade
 * color. Faces come back to front, already projected, so painting them in
 * order draws the object: the canvas, SVG and PDF all draw the same
 * polygons. Lengths are in the units of the outline (pixels around its
 * box's middle). Pure.
 */

export type ThreeDKind = 'plane' | 'extrude' | 'revolve' | 'inflate';

/** A bevel's profile, from the side to the face: straight, round, hollow, or a step. */
export type BevelShape = 'classic' | 'round' | 'cove' | 'step';

/** A bevel's profile: how far in and how far up, each 0–1, from its side (0, 0) to its face (1, 1). */
function bevelProfile(shape: BevelShape): [number, number][] {
  if (shape === 'step') {
    return [
      [0, 0],
      [0, 0.5],
      [0.5, 0.5],
      [0.5, 1],
      [1, 1],
    ];
  }
  if (shape === 'classic') {
    return [
      [0, 0],
      [1, 1],
    ];
  }
  return Array.from({ length: 7 }, (_, k): [number, number] => {
    const angle = (k / 6) * (Math.PI / 2);
    return shape === 'round'
      ? [1 - Math.cos(angle), Math.sin(angle)]
      : [Math.sin(angle), 1 - Math.cos(angle)];
  });
}

export type ThreeDSettings = {
  kind: ThreeDKind;
  /** Extrude: how deep; inflate: how high it puffs. In the outline's units. */
  depth: number;
  /** Inflate: how round it puffs, 0 (a cone from its edge) to 1 (round). */
  volume?: number;
  /** Inflate: puffed on its back too, else flat there. */
  bothSides?: boolean;
  /** Extrude: whether the front and back are closed (caps). */
  cap: boolean;
  /** Extrude: how far (degrees) the back turns from the front, the sides twisting. */
  twist?: number;
  /** Extrude: the back's size, 0–1 of the front's, the sides narrowing to it. */
  taper?: number;
  /**
   * Extrude: its edge cut in, as Illustrator's Bevel: the profile's shape,
   * how far in (`width`) and how deep (`height`), in the outline's units;
   * on its back too when `bothSides`.
   */
  bevel?: {
    shape: BevelShape;
    width: number;
    height: number;
    bothSides?: boolean;
  };
  /** Turns about X, Y and Z, in degrees, in that order. */
  rotateX: number;
  rotateY: number;
  rotateZ: number;
  /** Field of view, 0–160 degrees; 0 is no perspective. */
  perspective: number;
  /** Revolve: how far around (degrees) and the axis's offset from the box's left edge. */
  revolve: number;
  offset: number;
  /** Extrude: the side artwork lies on, clockwise from the one on the right (1); none when left out. */
  side?: number;
  /** Where the light comes from: around the picture (0 top, clockwise) and up from it (0–90). */
  lightAngle: number;
  lightHeight: number;
  /** The light's strength, the light everywhere and a highlight's, each 0–1. */
  intensity: number;
  ambient: number;
  highlight: number;
};

/** A face as drawn: its points on the picture, its loops (a cap with holes), how lit. */
export type ThreeDFace = {
  loops: { x: number; y: number }[][];
  /** Lit 0 (all shade) to 1 (the color as it is). */
  light: number;
  /** A highlight over it, 0–1 (toward white). */
  shine: number;
};

type Vec = [number, number, number];
const RAD = Math.PI / 180;

const cubic = (a: number, b: number, c: number, d: number, t: number) => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};

/**
 * A path as polylines: curves in a few steps (enough to look round when
 * lit face by face), straight lines at once; closed ones without repeating
 * their first point.
 */
export function outlineLoops(
  path: PathData,
): { points: PathXY[]; closed: boolean }[] {
  return path.flatMap(({ points, closed }) => {
    if (points.length < 2) return [];
    const out: PathXY[] = [{ x: points[0].x, y: points[0].y }];
    const segments = closed ? points.length : points.length - 1;
    for (let index = 0; index < segments; index++) {
      const from = points[index];
      const to = points[(index + 1) % points.length];
      const p1 = from.out ?? from;
      const p2 = to.in ?? to;
      const curved = !!(from.out || to.in);
      const reach =
        Math.hypot(p1.x - from.x, p1.y - from.y) +
        Math.hypot(p2.x - p1.x, p2.y - p1.y) +
        Math.hypot(to.x - p2.x, to.y - p2.y);
      const steps = curved
        ? Math.min(24, Math.max(4, Math.ceil(reach / 10)))
        : 1;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        out.push({
          x: cubic(from.x, p1.x, p2.x, to.x, t),
          y: cubic(from.y, p1.y, p2.y, to.y, t),
        });
      }
    }
    if (closed) out.pop();
    const kept = out.filter(
      (point, i) =>
        i === 0 ||
        Math.hypot(point.x - out[i - 1].x, point.y - out[i - 1].y) > 1e-6,
    );
    return kept.length > 1 ? [{ points: kept, closed }] : [];
  });
}

/** Rotation by X, then Y, then Z (degrees), as a function on points. */
function rotation(x: number, y: number, z: number) {
  const [cx, sx] = [Math.cos(x * RAD), Math.sin(x * RAD)];
  const [cy, sy] = [Math.cos(y * RAD), Math.sin(y * RAD)];
  const [cz, sz] = [Math.cos(z * RAD), Math.sin(z * RAD)];
  return ([px, py, pz]: Vec): Vec => {
    // X: y and z turn.
    const y1 = py * cx - pz * sx;
    const z1 = py * sx + pz * cx;
    // Y: x and z turn.
    const x2 = px * cy + z1 * sy;
    const z2 = -px * sy + z1 * cy;
    // Z: x and y turn.
    return [x2 * cz - y1 * sz, x2 * sz + y1 * cz, z2];
  };
}

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: Vec): Vec => {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
};

/** A polygon's normal (Newell's), unit; zero for a degenerate one. */
function normalOf(points: Vec[]): Vec {
  const n: Vec = [0, 0, 0];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return Math.hypot(...n) < 1e-12 ? [0, 0, 0] : unit(n);
}

/**
 * Closed loops (filled even-odd) each moved `width` into the fill point by
 * point, along the bisector of its two edges (a sharp corner at most 4
 * widths): the same points, so a ring of the original and a ring of this
 * one join face by face.
 */
export function insetLoops(loops: XY[][], width: number): XY[][] {
  if (!(width > 0)) return loops;
  return loops.map((loop) => {
    const n = loop.length;
    if (n < 3) return loop;
    const normal = (i: number) => {
      const a = loop[i];
      const b = loop[(i + 1) % n];
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
    };
    // Which way is in: off the middle of its longest edge.
    let longest = 0;
    let most = -1;
    for (let i = 0; i < n; i++) {
      const b = loop[(i + 1) % n];
      const length = Math.hypot(b.x - loop[i].x, b.y - loop[i].y);
      if (length > most) [longest, most] = [i, length];
    }
    const a = loop[longest];
    const b = loop[(longest + 1) % n];
    const left = normal(longest);
    const nudge = Math.max(most, 1) * 1e-4;
    const side = insideLoops(loops, {
      x: (a.x + b.x) / 2 + left.x * nudge,
      y: (a.y + b.y) / 2 + left.y * nudge,
    })
      ? 1
      : -1;
    return loop.map((point, i) => {
      const before = normal((i - 1 + n) % n);
      const after = normal(i);
      const mx = before.x + after.x;
      const my = before.y + after.y;
      const length = Math.hypot(mx, my);
      if (length < 1e-9) {
        return {
          x: point.x + after.x * width * side,
          y: point.y + after.y * width * side,
        };
      }
      const [ux, uy] = [mx / length, my / length];
      const reach = width / Math.max(0.25, ux * after.x + uy * after.y);
      return { x: point.x + ux * reach * side, y: point.y + uy * reach * side };
    });
  });
}

/**
 * The widest a bevel `width` may be on these loops: as wide as asked when
 * every point moved in stays inside the fill and clear of its edges, else
 * narrower (as a thin stroke of a letter holds a narrower bevel), so a
 * bevel never folds over itself into spikes.
 */
export function fittingInset(loops: XY[][], width: number): number {
  for (let w = width, k = 0; k < 12 && w > 1e-6; k++, w *= 0.75) {
    const moved = insetLoops(loops, w);
    const fits = moved.every((loop) =>
      loop.every(
        (point) =>
          insideLoops(loops, point) && edgeDistance(loops, point) >= w * 0.5,
      ),
    );
    if (fits) return w;
  }
  return 0;
}

/** Cells across its longer side an inflated object is faceted into. */
const INFLATE_CELLS = 24;

type XY = { x: number; y: number };

/** A polygon clipped to an upright rectangle (Sutherland–Hodgman). */
export function clipToRect(
  points: XY[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): XY[] {
  const sides = [
    (p: XY) => p.x - x0,
    (p: XY) => x1 - p.x,
    (p: XY) => p.y - y0,
    (p: XY) => y1 - p.y,
  ];
  let out = points;
  for (const inside of sides) {
    if (!out.length) break;
    const from = out;
    out = [];
    for (let i = 0; i < from.length; i++) {
      const a = from[i];
      const b = from[(i + 1) % from.length];
      const da = inside(a);
      const db = inside(b);
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
  }
  return out;
}

const areaOf = (points: XY[]) => {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
};

/** Whether `p` is inside `loops`, even-odd. */
function insideLoops(loops: XY[][], p: XY): boolean {
  let inside = false;
  for (const loop of loops) {
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const a = loop[i];
      const b = loop[j];
      if (
        a.y > p.y !== b.y > p.y &&
        p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
      ) {
        inside = !inside;
      }
    }
  }
  return inside;
}

/** How far `p` is from the nearest edge of `loops`. */
function edgeDistance(loops: XY[][], p: XY): number {
  let best = Number.POSITIVE_INFINITY;
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = Math.max(
        0,
        Math.min(
          1,
          ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1),
        ),
      );
      best = Math.min(best, Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t));
    }
  }
  return best;
}

/**
 * An inflated object's faces (Illustrator's Inflate): the outline's inside
 * (even-odd) cut into square cells, each a face lifted by how far its
 * points stand on a pillow (`pillowOf`), so the edge stays where it is and
 * the middle puffs `depth` high (`volume` from a cone to round); on its back too, or
 * the back a flat cap. The object is centered on its depth.
 */
function inflateSolids(
  loops: XY[][],
  settings: ThreeDSettings,
): {
  solids: Vec[][][];
  back: Vec[][] | null;
  /** How high its front stands at a point (its front surface). */
  front?: (p: XY) => number;
} {
  const all = loops.flat();
  if (!all.length || settings.depth <= 0) return { solids: [], back: null };
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [right, bottom] = [Math.max(...xs), Math.max(...ys)];
  const cell = Math.max(right - left, bottom - top) / INFLATE_CELLS || 1;
  const columns = Math.max(1, Math.ceil((right - left) / cell));
  const rows = Math.max(1, Math.ceil((bottom - top) / cell));
  const pillow = pillowOf(
    outlinesOf(loops.map((points) => ({ closed: true, points }))),
  );
  if (!pillow) return { solids: [], back: null };
  const volume = Math.max(0, Math.min(1, settings.volume ?? 0.5));
  // On its edge it stands at nothing, whatever the grid says there.
  const height = (p: XY) =>
    edgeDistance(loops, p) < 1e-3
      ? 0
      : settings.depth * puff(Math.min(1, riseAt(pillow, p)), volume);
  const both = !!settings.bothSides;
  const base = both ? 0 : -settings.depth / 2;
  const front: Vec[][][] = [];
  const behind: Vec[][][] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x0 = left + column * cell;
      const y0 = top + row * cell;
      const full = cell * cell * (1 - 1e-9);
      const parts: XY[][] = [];
      let crossed = false;
      let covers = 0;
      for (const loop of loops) {
        const part = clipToRect(loop, x0, y0, x0 + cell, y0 + cell);
        const area = Math.abs(areaOf(part));
        if (part.length < 3 || area < 1e-9) continue;
        parts.push(part);
        if (area >= full) covers += 1;
        else crossed = true;
      }
      // All of it in, or out (inside a hole): the cell itself, or nothing.
      if (!crossed && covers % 2 === 0) continue;
      const face = crossed
        ? parts
        : [
            [
              { x: x0, y: y0 },
              { x: x0 + cell, y: y0 },
              { x: x0 + cell, y: y0 + cell },
              { x: x0, y: y0 + cell },
            ],
          ];
      front.push(
        face.map((part) => part.map((p): Vec => [p.x, p.y, base + height(p)])),
      );
      if (both) {
        behind.push(
          face.map((part) => part.map((p): Vec => [p.x, p.y, -height(p)])),
        );
      }
    }
  }
  const back = both
    ? null
    : loops.map((loop) => loop.map((p): Vec => [p.x, p.y, base]));
  return {
    solids: [...behind, ...front],
    back,
    front: (p) => base + (insideLoops(loops, p) ? height(p) : 0),
  };
}

/**
 * Where a 3D object's front lies, for artwork mapped on it (Illustrator's
 * Map Art): a point of the outline's flat units where it lands on the
 * picture, and the front's outline there (to clip it by) and flat (to
 * place it in). Only a front that faces the eye.
 */
export type ThreeDFront = {
  map: (x: number, y: number) => XY;
  /** The front's loops, flat, in the outline's units. */
  flat: XY[][];
  /** The front's loops as drawn on the picture (even-odd). */
  drawn: XY[][];
  /** Where artwork goes by default, flat: the middle of `flat` when not said. */
  center?: XY;
  /** How it is lit there. */
  lit: Pick<ThreeDFace, 'light' | 'shine'>;
};

/** The longest stretch of a revolve's profile off its axis: the side artwork wraps round. */
function sideRun(
  loops: { points: XY[]; closed: boolean }[],
  axis: number,
): XY[] | null {
  let best: XY[] | null = null;
  let bestLength = 0;
  const lengthOf = (points: XY[]) =>
    points.reduce(
      (sum, p, i) =>
        i ? sum + Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) : 0,
      0,
    );
  for (const { points, closed } of loops) {
    const onAxis = (p: XY) => Math.abs(p.x - axis) < 1e-3;
    const off = (a: XY, b: XY) => !(onAxis(a) && onAxis(b));
    let ring = closed ? [...points, points[0]] : points;
    if (closed) {
      // Start just past a stretch on the axis, so the side is one run.
      const k = points.findIndex(
        (p, i) => !off(p, points[(i + 1) % points.length]),
      );
      if (k >= 0) {
        const start = (k + 1) % points.length;
        ring = [...points.slice(start), ...points.slice(0, start + 1)];
      }
    }
    let run: XY[] = [];
    const finish = () => {
      const length = lengthOf(run);
      if (run.length > 1 && length > bestLength) {
        best = run;
        bestLength = length;
      }
      run = [];
    };
    for (let i = 0; i + 1 < ring.length; i++) {
      if (off(ring[i], ring[i + 1])) {
        if (!run.length) run.push(ring[i]);
        run.push(ring[i + 1]);
      } else finish();
    }
    finish();
  }
  return best;
}

/**
 * A revolve's side as the surface artwork maps on (Illustrator's Map Art
 * on a bottle's label): flat, it is unrolled, round it (at its widest) by
 * along the profile. Artwork goes by default where it faces the eye, and
 * is cut to what faces it: a point of artwork round the back is pinched
 * onto the edge seen, so none shows through. Null when none of it faces
 * the eye.
 */
function revolveFront(
  run: XY[],
  axis: number,
  sweep: number,
  place: (p: Vec) => XY,
  facing: (p: Vec, normal: Vec) => number,
  lit: (normal: Vec) => ThreeDFront['lit'],
): ThreeDFront | null {
  const at = [0];
  for (let i = 1; i < run.length; i++) {
    at.push(
      at[i - 1] + Math.hypot(run[i].x - run[i - 1].x, run[i].y - run[i - 1].y),
    );
  }
  const length = at[at.length - 1];
  const radius = Math.max(...run.map((p) => Math.abs(p.x - axis)));
  if (!(length > 0) || !(radius > 0)) return null;
  const meanY = run.reduce((sum, p) => sum + p.y, 0) / run.length;
  // The profile at `s` along it: its point and its outward normal (r, y).
  const along = (s: number) => {
    const t = Math.max(0, Math.min(length, s));
    let i = 1;
    while (i < run.length - 1 && at[i] < t) i++;
    const [a, b] = [run[i - 1], run[i]];
    const k = at[i] > at[i - 1] ? (t - at[i - 1]) / (at[i] - at[i - 1]) : 0;
    const p = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    let [nr, ny] = [(b.y - a.y) / d, -(b.x - a.x) / d];
    const side = Math.sign(p.x - axis) || 1;
    // Outward: away from the axis, or (a flat top or bottom) from the middle.
    if (Math.abs(nr) < 1e-6 ? ny * (p.y - meanY) < 0 : nr * side < 0) {
      [nr, ny] = [-nr, -ny];
    }
    return { p, nr, ny };
  };
  const point3 = (angle: number, p: XY): Vec => {
    const r = p.x - axis;
    return [r * Math.cos(angle), p.y, r * Math.sin(angle)];
  };
  const normal3 = (angle: number, nr: number, ny: number): Vec => [
    nr * Math.cos(angle),
    ny,
    nr * Math.sin(angle),
  ];
  const facingAt = (angle: number, s: number) => {
    const { p, nr, ny } = along(s);
    return facing(point3(angle, p), normal3(angle, nr, ny));
  };
  // Where the side faces the eye most, halfway along it.
  const scan = Math.max(8, Math.ceil(sweep / RAD));
  let middle = 0;
  let most = Number.NEGATIVE_INFINITY;
  for (let i = 0; i <= scan; i++) {
    const angle = (i / scan) * sweep;
    const value = facingAt(angle, length / 2);
    if (value > most) [most, middle] = [value, angle];
  }
  if (!(most > 0)) return null;
  // Row by row along the profile: the stretch round it that faces the eye.
  const ROWS = 24;
  const step = sweep / scan;
  const rows = Array.from({ length: ROWS + 1 }, (_, k) => {
    const s = (k / ROWS) * length;
    if (facingAt(middle, s) <= 0) return null;
    let [a, b] = [middle, middle];
    while (a - step >= 0 && facingAt(a - step, s) > 0) a -= step;
    while (b + step <= sweep && facingAt(b + step, s) > 0) b += step;
    return { s, a, b };
  });
  let [low, high] = [ROWS / 2, ROWS / 2];
  if (!rows[low]) return null;
  while (low > 0 && rows[low - 1]) low--;
  while (high < ROWS && rows[high + 1]) high++;
  const seen = rows.slice(low, high + 1) as {
    s: number;
    a: number;
    b: number;
  }[];
  const [first, last] = [seen[0].s, seen[seen.length - 1].s];
  const bounds = (s: number) => {
    const t = Math.max(first, Math.min(last, s));
    const k = Math.min(
      seen.length - 1,
      Math.max(
        0,
        Math.floor(((t - first) / (last - first || 1)) * (seen.length - 1)),
      ),
    );
    const [r0, r1] = [seen[k], seen[Math.min(seen.length - 1, k + 1)]];
    const f = r1.s > r0.s ? (t - r0.s) / (r1.s - r0.s) : 0;
    return {
      s: t,
      a: r0.a + (r1.a - r0.a) * f,
      b: r0.b + (r1.b - r0.b) * f,
    };
  };
  const onSide = (angle: number, s: number) => place(point3(angle, along(s).p));
  const map = (x: number, y: number) => {
    const { s, a, b } = bounds(y);
    return onSide(Math.max(a, Math.min(b, x / radius)), s);
  };
  // What faces the eye, as drawn: across the top, down one edge, back, up.
  const EDGE = 24;
  const drawn: XY[] = [];
  const across = (row: { s: number; a: number; b: number }, back: boolean) => {
    for (let i = 0; i <= EDGE; i++) {
      const k = back ? EDGE - i : i;
      drawn.push(onSide(row.a + ((row.b - row.a) * k) / EDGE, row.s));
    }
  };
  across(seen[0], false);
  for (const row of seen.slice(1, -1)) drawn.push(onSide(row.b, row.s));
  across(seen[seen.length - 1], true);
  for (const row of seen.slice(1, -1).reverse())
    drawn.push(onSide(row.a, row.s));
  const width = sweep * radius;
  return {
    map,
    flat: [
      [
        { x: 0, y: 0 },
        { x: width, y: 0 },
        { x: width, y: length },
        { x: 0, y: length },
      ],
    ],
    drawn: [drawn],
    center: { x: middle * radius, y: length / 2 },
    lit: lit(normal3(middle, along(length / 2).nr, along(length / 2).ny)),
  };
}

/** Toward the light `settings` say, unit. */
export function towardLight(
  settings: Pick<ThreeDSettings, 'lightAngle' | 'lightHeight'>,
): Vec {
  const [angle, height] = [
    settings.lightAngle * RAD,
    settings.lightHeight * RAD,
  ];
  return unit([
    Math.sin(angle) * Math.cos(height),
    -Math.cos(angle) * Math.cos(height),
    Math.sin(height),
  ]);
}

/**
 * What an object turns about, across its box from its middle: the middle,
 * but a revolve's axis (its left edge, moved by the offset).
 */
export const pivotOf = (
  size: { width: number },
  { kind, offset }: Pick<ThreeDSettings, 'kind' | 'offset'>,
) => (kind === 'revolve' ? offset - size.width / 2 : 0);

/**
 * How far the eye is from the object's middle, 0 for no perspective: the
 * object fills the field of view across, and never reaches the eye
 * whichever way it is turned.
 */
export function eyeOf(
  size: { width: number; height: number },
  settings: Pick<ThreeDSettings, 'kind' | 'depth' | 'offset' | 'perspective'>,
): number {
  const fov = Math.min(160, Math.max(0, settings.perspective));
  if (!(fov > 0)) return 0;
  const round = settings.kind === 'revolve';
  // A revolve is as wide and deep as its outline swings round.
  const width = round
    ? 2 * Math.max(settings.offset, size.width - settings.offset)
    : size.width;
  const depth = round ? width : settings.kind === 'plane' ? 0 : settings.depth;
  const reach = Math.max(width, size.height, depth, 1);
  return (
    reach / 2 / Math.tan((fov * RAD) / 2) +
    Math.hypot(width, size.height, depth) / 2
  );
}

/**
 * The faces of `path` (closed outlines fill; a revolve takes open ones too)
 * in 3D as `settings` say, `size` the box they are in (the axis of a
 * revolve is its left edge), back to front.
 */
export function threeDFaces(
  path: PathData,
  size: { width: number; height: number },
  settings: ThreeDSettings,
): ThreeDFace[] {
  return threeDScene(path, size, settings).faces;
}

/** `threeDFaces`, and its front (`ThreeDFront`) when it shows one. */
export function threeDScene(
  path: PathData,
  size: { width: number; height: number },
  settings: ThreeDSettings,
): { faces: ThreeDFace[]; front: ThreeDFront | null } {
  const loops = outlineLoops(path);
  // Its front as a surface: flat loops and how high each point stands.
  let surface: { flat: XY[][]; z: (p: XY) => number } | null = null;
  // A revolve's side, artwork wraps round: its profile off the axis.
  let side: { run: XY[]; axis: number; sweep: number } | null = null;
  // Each face: its loops (a cap has its holes).
  const solids: Vec[][][] = [];
  // A cap's side (+1 front, −1 back) by its face; sides have none.
  const caps = new Map<Vec[][], 1 | -1>();
  if (settings.kind === 'revolve') {
    const axis = pivotOf(size, settings);
    const sweep = Math.max(1, Math.min(360, settings.revolve));
    const run = sideRun(loops, axis);
    if (run) side = { run, axis, sweep: sweep * RAD };
    const steps = Math.max(3, Math.round((sweep / 360) * 48));
    for (const { points, closed } of loops) {
      const profile = closed ? [...points, points[0]] : points;
      const rings = Array.from({ length: steps + 1 }, (_, s) => {
        const angle = (s / steps) * sweep * RAD;
        return profile.map((p): Vec => {
          const r = p.x - axis;
          return [r * Math.cos(angle), p.y, r * Math.sin(angle)];
        });
      });
      const quads: Vec[][] = [];
      for (let s = 0; s < steps; s++) {
        for (let i = 0; i + 1 < profile.length; i++) {
          quads.push([
            rings[s][i],
            rings[s][i + 1],
            rings[s + 1][i + 1],
            rings[s + 1][i],
          ]);
        }
      }
      solids.push(...quads.map((quad) => [quad]));
    }
  } else if (settings.kind === 'inflate') {
    const closed = loops
      .filter((loop) => loop.closed)
      .map((loop) => loop.points);
    const { solids: puffed, back, front } = inflateSolids(closed, settings);
    if (front) surface = { flat: closed, z: front };
    solids.push(...puffed);
    if (back) {
      solids.push(back);
      caps.set(back, -1);
    }
  } else {
    const closed = loops
      .filter((loop) => loop.closed)
      .map((loop) => loop.points);
    const extrude = settings.kind === 'extrude';
    const half = extrude ? settings.depth / 2 : 0;
    const twist = extrude ? (settings.twist ?? 0) : 0;
    const taper = extrude
      ? Math.max(0.01, Math.min(1, settings.taper ?? 1))
      : 1;
    const bevel = extrude && half > 0 ? settings.bevel : undefined;
    const both = !!bevel?.bothSides;
    // How deep the bevel cuts: never past the middle (both sides) or the back.
    const deep = bevel
      ? Math.max(0, Math.min(bevel.height, both ? half : 2 * half))
      : 0;
    const steps =
      bevel && deep > 0 && bevel.width > 0 ? bevelProfile(bevel.shape) : null;
    const insets = new Map<number, XY[][]>();
    const insetBy = (amount: number) => {
      let found = insets.get(amount);
      if (!found) {
        found = insetLoops(closed, amount);
        insets.set(amount, found);
      }
      return found;
    };
    // A ring of the outline moved `inset` in, at depth `z`: turned and
    // narrowed as far from the front to the back as it is.
    const ring = (inset: number, z: number) => {
      const t = half > 0 ? (half - z) / (2 * half) : 0;
      const scale = 1 + (taper - 1) * t;
      const [cos, sin] = [Math.cos(twist * t * RAD), Math.sin(twist * t * RAD)];
      return insetBy(inset).map((points) =>
        points.map(
          (p): Vec => [
            (p.x * cos - p.y * sin) * scale,
            (p.x * sin + p.y * cos) * scale,
            z,
          ],
        ),
      );
    };
    const width = steps && bevel ? fittingInset(closed, bevel.width) : 0;
    if (settings.kind === 'plane' || settings.cap) {
      const front = ring(width, half);
      surface = { flat: insetBy(width), z: () => half };
      solids.push(front);
      if (extrude) {
        const back = ring(both ? width : 0, -half);
        solids.push(back);
        caps.set(front, 1).set(back, -1);
      }
    }
    if (extrude && half > 0) {
      // From the front to the back: the bevel's rings, the side's (one each
      // 10° of twist), the back bevel's.
      const top = steps ? half - deep : half;
      const bottom = steps && both ? -half + deep : -half;
      const sides = twist
        ? Math.max(
            1,
            Math.ceil((Math.abs(twist) * (top - bottom)) / (2 * half) / 10),
          )
        : 1;
      const path: { inset: number; z: number }[] = [];
      if (steps) {
        for (const [inset, rise] of [...steps].reverse()) {
          path.push({ inset: inset * width, z: top + rise * deep });
        }
      }
      for (let k = steps ? 1 : 0; k <= sides; k++) {
        path.push({ inset: 0, z: top - ((top - bottom) * k) / sides });
      }
      if (steps && both) {
        for (const [inset, rise] of steps.slice(1)) {
          path.push({ inset: inset * width, z: bottom - rise * deep });
        }
      }
      const all = path.map(({ inset, z }) => ring(inset, z));
      for (let r = 0; r + 1 < all.length; r++) {
        all[r].forEach((near, loop) => {
          const far = all[r + 1][loop];
          for (let i = 0; i < near.length; i++) {
            const j = (i + 1) % near.length;
            solids.push([[near[i], near[j], far[j], far[i]]]);
          }
        });
      }
    }
  }

  const turn = rotation(settings.rotateX, settings.rotateY, settings.rotateZ);
  const eye = eyeOf(size, settings);
  const pivot = pivotOf(size, settings);
  const project = ([x, y, z]: Vec) => {
    const scale = eye ? eye / Math.max(eye - z, 1e-3) : 1;
    return { x: pivot + x * scale, y: y * scale };
  };
  const toLight = towardLight(settings);
  const half = unit([toLight[0], toLight[1], toLight[2] + 1]);

  // Whether a cap faces the eye: the whole solid lies behind the plane of
  // the one that does, so it is drawn over everything; the other, under.
  const facesEye = (side: 1 | -1) => {
    const normal = turn([0, 0, side]);
    const [x, y, z] = turn([0, 0, (side * settings.depth) / 2]);
    const toEye: Vec = eye ? [-x, -y, eye - z] : [0, 0, 1];
    return dot(normal, toEye) > 0;
  };
  // How a face turned to `normal` is lit, on the side of it seen.
  const litBy = (normal: Vec): ThreeDFront['lit'] => {
    const way = normal[2] < 0 ? -1 : 1;
    const diffuse = Math.max(0, way * dot(normal, toLight));
    return {
      light: Math.min(
        1,
        settings.ambient +
          (1 - settings.ambient) * settings.intensity * diffuse,
      ),
      shine: Math.min(
        1,
        settings.highlight *
          Math.max(0, way * dot(normal, half)) ** 24 *
          diffuse,
      ),
    };
  };
  const faces: (ThreeDFace & { depth: number })[] = [];
  for (const solid of solids) {
    const turned = solid.map((loop) => loop.map(turn));
    const all = turned.flat();
    if (all.length < 3) continue;
    const side = caps.get(solid);
    const depth =
      side === undefined
        ? all.reduce((sum, point) => sum + point[2], 0) / all.length
        : facesEye(side)
          ? Number.POSITIVE_INFINITY
          : Number.NEGATIVE_INFINITY;
    faces.push({
      loops: turned.map((loop) => loop.map(project)),
      ...litBy(normalOf(turned[0])),
      depth,
    });
  }
  // Farthest first: a painter's order (caps first or last, as they face).
  faces.sort((a, b) => (a.depth === b.depth ? 0 : a.depth - b.depth));
  const shown = faces.map(({ depth: _, ...face }) => face);
  if (side) {
    const toEye = (p: Vec): Vec =>
      eye ? [-p[0], -p[1], eye - p[2]] : [0, 0, 1];
    const front = revolveFront(
      side.run,
      side.axis,
      side.sweep,
      (p) => project(turn(p)),
      (p, normal) => {
        const turned = turn(p);
        const view = unit(toEye(turned));
        return dot(turn(normal), view);
      },
      (normal) => litBy(turn(normal)),
    );
    return { faces: shown, front };
  }
  // The front faces the eye: a plane either way, the rest on their front.
  const showsFront = settings.kind === 'plane' || facesEye(1);
  if (!surface || !showsFront || !surface.flat.length) {
    return { faces: shown, front: null };
  }
  const { flat, z } = surface;
  const map = (x: number, y: number) => project(turn([x, y, z({ x, y })]));
  return {
    faces: shown,
    front: {
      map,
      flat,
      drawn: flat.map((loop) => loop.map((p) => map(p.x, p.y))),
      lit: litBy(turn([0, 0, 1])),
    },
  };
}

/** A face's color: `color` lit toward `shade`, a highlight toward white. */
export function litColor(
  color: readonly number[],
  shade: readonly number[],
  face: Pick<ThreeDFace, 'light' | 'shine'>,
): [number, number, number] {
  const lit = [0, 1, 2].map(
    (c) => shade[c] + (color[c] - shade[c]) * face.light,
  );
  return lit.map((value) => Math.round(value + (255 - value) * face.shine)) as [
    number,
    number,
    number,
  ];
}
