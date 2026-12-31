import { describe, expect, it } from 'vitest';

import { carriedAlong } from '../../src/core/carried';
import type { PathData } from '../../src/core/path/vector-path';

const line = (...points: [number, number][]) => ({
  closed: false,
  points: points.map(([x, y]) => ({ x, y })),
});
const box = {
  closed: true,
  points: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ],
};
/** A square with a line down it. */
const down = (x: number): PathData => [box, line([x, 0], [x, 100])];

describe('carriedAlong', () => {
  it('keeps a place on its side of a line drawn past it', () => {
    const places = [
      { x: 25, y: 50 },
      { x: 75, y: 50 },
    ];
    for (const to of [10, 30, 60, 90]) {
      const [left, right] = carriedAlong(places, down(50), down(to));
      expect(left.x).toBeGreaterThan(0);
      expect(left.x).toBeLessThan(to);
      expect(right.x).toBeGreaterThan(to);
      expect(right.x).toBeLessThan(100);
    }
  });

  it('goes back with the line, in one go or in many', () => {
    let places = [{ x: 25, y: 50 }];
    for (let x = 50; x > 10; x--) {
      places = carriedAlong(places, down(x), down(x - 1));
      expect(places[0].x).toBeLessThan(x - 1);
    }
    const [back] = carriedAlong(places, down(10), down(50));
    expect(back.x).toBeGreaterThan(0);
    expect(back.x).toBeLessThan(50);
  });

  it('takes a place on a line along with it, and all with a drawing moved whole', () => {
    const [on] = carriedAlong([{ x: 50, y: 50 }], down(50), down(70));
    expect(on.x).toBeCloseTo(70, 3);
    const moved = down(50).map((subpath) => ({
      ...subpath,
      points: subpath.points.map(({ x, y }) => ({ x: x + 7, y: y - 4 })),
    }));
    const [with_] = carriedAlong([{ x: 20, y: 30 }], down(50), moved);
    expect(with_.x).toBeCloseTo(27, 6);
    expect(with_.y).toBeCloseTo(26, 6);
  });

  it('leaves places be when nothing moves or the points are others', () => {
    const places = [{ x: 25, y: 50 }];
    expect(carriedAlong(places, down(50), down(50))).toEqual(places);
    expect(carriedAlong(places, down(50), [box])).toEqual(places);
  });
});
