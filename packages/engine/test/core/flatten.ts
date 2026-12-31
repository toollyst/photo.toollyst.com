import type { PathData, PathXY } from '../../src/core/path/vector-path';

/** A point along a cubic curve. */
function cubic(a: PathXY, b: PathXY, c: PathXY, d: PathXY, t: number): PathXY {
  const u = 1 - t;
  return {
    x:
      u * u * u * a.x +
      3 * u * u * t * b.x +
      3 * u * t * t * c.x +
      t * t * t * d.x,
    y:
      u * u * u * a.y +
      3 * u * u * t * b.y +
      3 * u * t * t * c.y +
      t * t * t * d.y,
  };
}

/** Each subpath as a polygon, its curves cut fine. */
export function flatten(path: PathData): PathXY[][] {
  return path.map(({ points }) =>
    points.flatMap((from, index) => {
      const to = points[(index + 1) % points.length];
      if (!from.out && !to.in) return [from];
      return Array.from({ length: 64 }, (_, step) =>
        cubic(from, from.out ?? from, to.in ?? to, to, step / 64),
      );
    }),
  );
}
