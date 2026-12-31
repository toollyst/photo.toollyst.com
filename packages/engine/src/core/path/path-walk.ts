import type { PathData, PathXY } from './vector-path';

/*
 * Walking along a path by distance: where a point that far along it is and
 * which way the path runs there. Text set on a path places each letter
 * with it. The path's curves are followed as short straight steps, fine
 * enough that the turn between two steps is never seen.
 */

export type PathWalk = {
  /** The whole length, in the units the path was mapped to. */
  length: number;
  closed: boolean;
  /**
   * The point `distance` along, and the way the path runs there (radians,
   * 0 along +x, y down). Past either end it goes on straight, or around
   * a closed path.
   */
  at(distance: number): { x: number; y: number; angle: number };
};

const cubic = (a: number, b: number, c: number, d: number, t: number) => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};

/**
 * The first part of `path` with a length (its points placed by `map`) as a
 * walk; null when it has none. Text runs along one path, as in Illustrator.
 * Curves are steps of about two units, so the way turns by too little to
 * see from one step to the next; at a corner it turns at once.
 */
/** A subpath as short straight steps: its points and the length up to each. */
export type Polyline = {
  xs: number[];
  ys: number[];
  /** The length up to each point; the last is the whole length. */
  sums: number[];
  closed: boolean;
};

/**
 * `subpath` (its points placed by `map`) as straight steps of about two
 * units along its curves, at once along its straight lines, leaving out
 * steps of no length. A closed one ends back at its first point. Null
 * when it has no length.
 */
export function polylineOf(
  { closed, points }: PathData[number],
  map: (point: PathXY) => PathXY = (point) => point,
): Polyline | null {
  if (points.length < 2) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  const first = map(points[0]);
  xs.push(first.x);
  ys.push(first.y);
  const segments = closed ? points.length : points.length - 1;
  for (let index = 0; index < segments; index++) {
    const from = points[index];
    const to = points[(index + 1) % points.length];
    const p0 = map(from);
    const p3 = map(to);
    const p1 = map(from.out ?? from);
    const p2 = map(to.in ?? to);
    const reach =
      Math.hypot(p1.x - p0.x, p1.y - p0.y) +
      Math.hypot(p2.x - p1.x, p2.y - p1.y) +
      Math.hypot(p3.x - p2.x, p3.y - p2.y);
    const curved = !!(from.out || to.in);
    const steps = curved
      ? Math.min(256, Math.max(12, Math.ceil(reach / 2)))
      : 1;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      xs.push(cubic(p0.x, p1.x, p2.x, p3.x, t));
      ys.push(cubic(p0.y, p1.y, p2.y, p3.y, t));
    }
  }
  // Lengths up to each point, leaving out steps of no length.
  const keptX = [xs[0]];
  const keptY = [ys[0]];
  const sums = [0];
  for (let i = 1; i < xs.length; i++) {
    const step = Math.hypot(
      xs[i] - keptX[keptX.length - 1],
      ys[i] - keptY[keptY.length - 1],
    );
    if (step < 1e-9) continue;
    keptX.push(xs[i]);
    keptY.push(ys[i]);
    sums.push(sums[sums.length - 1] + step);
  }
  if (!(sums[sums.length - 1] > 0)) return null;
  return { xs: keptX, ys: keptY, sums, closed };
}

export function walkPath(
  path: PathData,
  map: (point: PathXY) => PathXY = (point) => point,
): PathWalk | null {
  for (const subpath of path) {
    const line = polylineOf(subpath, map);
    if (line) return walkLine(line);
  }
  return null;
}

/** A walk along one polyline (see `polylineOf`). */
export function walkLine(line: Polyline): PathWalk {
  const { xs: keptX, ys: keptY, sums, closed } = line;
  const length = sums[sums.length - 1];
  const last = sums.length - 1;
  const angleOf = (i: number) =>
    Math.atan2(keptY[i + 1] - keptY[i], keptX[i + 1] - keptX[i]);
  return {
    length,
    closed,
    at(distance) {
      let d = distance;
      if (closed) d = ((d % length) + length) % length;
      // Which step holds it: the last one whose start is at or before it.
      let lo = 0;
      let hi = last - 1;
      if (d >= sums[last]) lo = last - 1;
      else if (d > 0) {
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (sums[mid] <= d) lo = mid;
          else hi = mid - 1;
        }
      }
      const span = sums[lo + 1] - sums[lo];
      const f = (d - sums[lo]) / span;
      return {
        x: keptX[lo] + (keptX[lo + 1] - keptX[lo]) * f,
        y: keptY[lo] + (keptY[lo + 1] - keptY[lo]) * f,
        angle: angleOf(lo),
      };
    },
  };
}

/** How far along a line the place on it nearest a point is, and how far off it the point is. */
export function nearestAlong(
  { xs, ys, sums }: Polyline,
  x: number,
  y: number,
): { along: number; off: number } {
  let best = { along: 0, off: Number.POSITIVE_INFINITY };
  for (let i = 0; i + 1 < xs.length; i++) {
    const [dx, dy] = [xs[i + 1] - xs[i], ys[i + 1] - ys[i]];
    const span = dx * dx + dy * dy;
    const t = span
      ? Math.max(0, Math.min(1, ((x - xs[i]) * dx + (y - ys[i]) * dy) / span))
      : 0;
    const off = Math.hypot(x - xs[i] - t * dx, y - ys[i] - t * dy);
    if (off < best.off) {
      best = { along: sums[i] + t * (sums[i + 1] - sums[i]), off };
    }
  }
  return best;
}
