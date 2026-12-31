import { describe, expect, it } from 'vitest';
import { curvaturePath } from '../../../src/core/path/curvature';
import type { PathPoint, PathXY } from '../../../src/core/path/vector-path';

/** A point along the curve from `a` to `b` at `t`. */
function along(a: PathPoint, b: PathPoint, t: number): PathXY {
  const p1 = a.out ?? a;
  const p2 = b.in ?? b;
  const u = 1 - t;
  const at = (k: 'x' | 'y') =>
    u * u * u * a[k] +
    3 * u * u * t * p1[k] +
    3 * u * t * t * p2[k] +
    t * t * t * b[k];
  return { x: at('x'), y: at('y') };
}

/** How far the path strays from the circle of radius `r` round the origin. */
function strays(points: PathPoint[], closed: boolean, r: number) {
  let most = 0;
  const spans = closed ? points.length : points.length - 1;
  for (let i = 0; i < spans; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    for (let t = 0; t <= 1; t += 0.05) {
      const p = along(a, b, t);
      most = Math.max(most, Math.abs(Math.hypot(p.x, p.y) - r));
    }
  }
  return most;
}

const onCircle = (count: number, r: number, from = 0, to = 2 * Math.PI) =>
  Array.from({ length: count }, (_, k) => {
    const turn =
      from + ((to - from) * k) / (closed(from, to) ? count : count - 1);
    return { x: r * Math.cos(turn), y: r * Math.sin(turn) };
  });
const closed = (from: number, to: number) => to - from >= 2 * Math.PI - 1e-9;

describe('the Curvature tool', () => {
  it('draws a circle through four points clicked round one', () => {
    const path = curvaturePath(onCircle(4, 100), true);
    expect(path.closed).toBe(true);
    expect(path.points).toHaveLength(4);
    expect(strays(path.points, true, 100)).toBeLessThan(0.1);
  });

  it('draws an arc through three points, its ends turning as an arc’s do', () => {
    const path = curvaturePath(onCircle(3, 100, 0, Math.PI), false);
    expect(path.closed).toBe(false);
    expect(strays(path.points, false, 100)).toBeLessThan(0.5);
  });

  it('breaks the path at a corner, a point given twice', () => {
    const path = curvaturePath(
      [
        { x: 0, y: 0 },
        { x: 50, y: 40 },
        { x: 100, y: 0 },
        { x: 100, y: 0 },
        { x: 150, y: 40 },
        { x: 200, y: 0 },
      ],
      false,
    );
    expect(path.points).toHaveLength(5);
    const corner = path.points[2];
    expect(corner.in).toBeUndefined();
    expect(corner.out).toBeUndefined();
    expect(path.points[1].in && path.points[1].out).toBeTruthy();
  });

  it('draws a straight line between two points', () => {
    const path = curvaturePath(
      [
        { x: 0, y: 0 },
        { x: 10, y: 5 },
      ],
      true,
    );
    expect(path.closed).toBe(false);
    expect(path.points.every((point) => !point.in && !point.out)).toBe(true);
  });
});
