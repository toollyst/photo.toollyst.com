import {
  type Cubic,
  cubicAt,
  isStraight,
  segmentCount,
  segmentOf,
} from './path-edit';
import type { PathData, PathXY } from './vector-path';

/*
 * Where a straight line from a place meets a path as draftsmen want it:
 * touching its curve (a tangent), or standing square to it (Illustrator's
 * Snap to Tangent and to Perpendicular, on curves too). Pure.
 */

/** A segment to be met, and the box round it. */
export type Touchable = {
  curve: Cubic;
  straight: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};

export type Touch = PathXY & { how: 'tangent' | 'square' };

/** Parts of a curve a root is looked for in. */
const PARTS = 24;

/** The segments of paths, to be met by a line. */
export const touchables = (path: PathData): Touchable[] =>
  path.flatMap((subpath) =>
    Array.from({ length: segmentCount(subpath) }, (_, i): Touchable => {
      const curve = segmentOf(subpath, i) as Cubic;
      const xs = curve.map(({ x }) => x);
      const ys = curve.map(({ y }) => y);
      return {
        curve,
        straight: isStraight(subpath, i),
        x0: Math.min(...xs),
        y0: Math.min(...ys),
        x1: Math.max(...xs),
        y1: Math.max(...ys),
      };
    }),
  );

/** Which way a curve goes at `t`. */
function wayAt([p0, c1, c2, p3]: Cubic, t: number): PathXY {
  const u = 1 - t;
  const [a, b, c] = [3 * u * u, 6 * u * t, 3 * t * t];
  return {
    x: a * (c1.x - p0.x) + b * (c2.x - c1.x) + c * (p3.x - c2.x),
    y: a * (c1.y - p0.y) + b * (c2.y - c1.y) + c * (p3.y - c2.y),
  };
}

/**
 * Where along a segment a line from `from` meets it so: `how` is nothing
 * there. A straight one is touched nowhere.
 */
function places(
  { curve, straight }: Touchable,
  from: PathXY,
  how: Touch['how'],
): PathXY[] {
  if (how === 'tangent' && straight) return [];
  if (straight) {
    const [a, , , b] = curve;
    const d = { x: b.x - a.x, y: b.y - a.y };
    const long = d.x * d.x + d.y * d.y;
    const t = long
      ? ((from.x - a.x) * d.x + (from.y - a.y) * d.y) / long
      : Number.NaN;
    return t >= 0 && t <= 1 ? [{ x: a.x + d.x * t, y: a.y + d.y * t }] : [];
  }
  const off = (t: number) => {
    const at = cubicAt(curve, t);
    const way = wayAt(curve, t);
    const [x, y] = [at.x - from.x, at.y - from.y];
    return how === 'tangent' ? x * way.y - y * way.x : x * way.x + y * way.y;
  };
  const found: PathXY[] = [];
  let before = off(0);
  for (let i = 1; i <= PARTS; i++) {
    const now = off(i / PARTS);
    if (before === 0 || before * now < 0) {
      let [low, high] = [(i - 1) / PARTS, i / PARTS];
      for (let k = 0; k < 50 && before !== 0; k++) {
        const middle = (low + high) / 2;
        if (off(middle) * before > 0) low = middle;
        else high = middle;
      }
      found.push(cubicAt(curve, before === 0 ? (i - 1) / PARTS : low));
    }
    before = now;
  }
  return found;
}

/**
 * The place within `reach` of `near` where a straight line from `from`
 * touches one of the curves or stands square to it, the nearest; null when
 * there is none. Not where the line begins.
 */
export function touchNear(
  from: PathXY,
  near: PathXY,
  segments: readonly Touchable[],
  reach: number,
): Touch | null {
  let best: Touch | null = null;
  let far = reach;
  for (const segment of segments) {
    if (
      near.x < segment.x0 - reach ||
      near.x > segment.x1 + reach ||
      near.y < segment.y0 - reach ||
      near.y > segment.y1 + reach
    ) {
      continue;
    }
    for (const how of ['tangent', 'square'] as const) {
      for (const at of places(segment, from, how)) {
        const away = Math.hypot(at.x - near.x, at.y - near.y);
        if (away > far || Math.hypot(at.x - from.x, at.y - from.y) < reach) {
          continue;
        }
        far = away;
        best = { ...at, how };
      }
    }
  }
  return best;
}
