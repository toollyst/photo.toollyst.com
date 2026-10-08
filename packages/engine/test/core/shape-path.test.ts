import { describe, expect, it } from 'vitest';

import type { PathXY } from '../../src/core/vector-path';
import { traceShape } from '../../src/layers/shape/geometry';
import { shapePath } from '../../src/layers/shape/to-path';
import { flatten } from './flatten';

const props = (
  shape: string,
  more: Partial<{ points: number; depth: number; radius: number }> = {},
) => ({
  shape,
  points: 5,
  depth: 50,
  radius: 0,
  ...more,
});

/** The corners traceShape draws with straight lines, in 0–1 units of a w×h box. */
function corners(shape: string, w: number, h: number, more = {}) {
  const points: PathXY[] = [];
  const at = (x: number, y: number) =>
    points.push({ x: x / w + 0.5, y: y / h + 0.5 });
  traceShape(
    {
      moveTo: at,
      lineTo: at,
      arcTo: () => {},
      ellipse: () => {},
      roundRect: () => {},
      closePath: () => {},
    },
    props(shape, more),
    w,
    h,
    0,
  );
  return points;
}

describe('shapes as paths', () => {
  it('a rectangle is its four corners, closed', () => {
    expect(shapePath(props('rect'), { width: 200, height: 100 })).toEqual([
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
      },
    ]);
  });

  it('polygons, stars and arrows keep the corners the canvas draws', () => {
    for (const [shape, more] of [
      ['polygon', { points: 6 }],
      ['star', { points: 5, depth: 40 }],
      ['arrow', {}],
    ] as const) {
      const [subpath] = shapePath(props(shape, more), {
        width: 300,
        height: 120,
      });
      expect(subpath.closed).toBe(true);
      const expected = corners(shape, 300, 120, more);
      expect(subpath.points).toHaveLength(expected.length);
      subpath.points.forEach((point, index) => {
        expect(point.x).toBeCloseTo(expected[index].x, 4);
        expect(point.y).toBeCloseTo(expected[index].y, 4);
        expect(point.in ?? point.out).toBeUndefined();
      });
    }
  });

  it('an ellipse is four curves that stay on it', () => {
    const path = shapePath(props('ellipse'), { width: 400, height: 200 });
    expect(path).toHaveLength(1);
    expect(path[0].closed).toBe(true);
    expect(path[0].points).toHaveLength(4);
    for (const ring of flatten(path)) {
      for (const { x, y } of ring) {
        // On the ellipse inscribed in the box, to a fraction of a percent.
        expect(Math.hypot((x - 0.5) * 2, (y - 0.5) * 2)).toBeCloseTo(1, 3);
      }
    }
  });

  it('round corners are arcs of the radius, in the box’s proportions', () => {
    const width = 400;
    const height = 200;
    const radius = 25; // % of the shorter side: 50 px
    const path = shapePath(props('rect', { radius }), { width, height });
    expect(path[0].points).toHaveLength(8);
    const r = 50;
    // The top left corner's centre, in pixels.
    const centre = { x: r, y: r };
    const ring = flatten(path)[0].map(({ x, y }) => ({
      x: x * width,
      y: y * height,
    }));
    const inCorner = ring.filter(({ x, y }) => x < r && y < r);
    expect(inCorner.length).toBeGreaterThan(10);
    for (const point of inCorner) {
      expect(Math.hypot(point.x - centre.x, point.y - centre.y)).toBeCloseTo(
        r,
        1,
      );
    }
  });

  it('a speech bubble is one closed outline in its box', () => {
    const path = shapePath(props('bubble', { radius: 20 }), {
      width: 300,
      height: 200,
    });
    expect(path).toHaveLength(1);
    expect(path[0].closed).toBe(true);
    for (const { x, y } of flatten(path)[0]) {
      expect(x).toBeGreaterThanOrEqual(-1e-4);
      expect(x).toBeLessThanOrEqual(1 + 1e-4);
      expect(y).toBeGreaterThanOrEqual(-1e-4);
      expect(y).toBeLessThanOrEqual(1 + 1e-4);
    }
    // The tail reaches the bottom.
    expect(Math.max(...path[0].points.map((point) => point.y))).toBeCloseTo(
      1,
      4,
    );
  });

  it('a line is open, across the middle', () => {
    expect(shapePath(props('line'), { width: 100, height: 10 })).toEqual([
      {
        closed: false,
        points: [
          { x: 0, y: 0.5 },
          { x: 1, y: 0.5 },
        ],
      },
    ]);
  });
});
