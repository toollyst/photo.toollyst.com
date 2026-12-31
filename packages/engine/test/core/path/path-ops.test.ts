import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  combinePaths,
  knife,
  type Outline,
  outlinesAt,
  overlapAt,
  type Paper,
} from '../../../src/core/path/path-ops';
import type { PathData, PathXY } from '../../../src/core/path/vector-path';
import { shapePath } from '../../../src/layers/shape/to-path';
import { flatten } from '../flatten';

const lib = paper as unknown as Paper;

/** The filled area, even-odd, counted on a half-pixel grid. */
function area(path: PathData): number {
  const rings = flatten(path);
  const all = rings.flat();
  const xs = all.map((point) => point.x);
  const ys = all.map((point) => point.y);
  const inside = (x: number, y: number) =>
    rings.reduce((odd, ring) => {
      let crossing = odd;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i];
        const b = ring[j];
        if (
          a.y > y !== b.y > y &&
          x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x
        ) {
          crossing = !crossing;
        }
      }
      return crossing;
    }, false);
  let count = 0;
  for (let x = Math.min(...xs) + 0.25; x < Math.max(...xs); x += 0.5) {
    for (let y = Math.min(...ys) + 0.25; y < Math.max(...ys); y += 0.5) {
      if (inside(x, y)) count++;
    }
  }
  return count * 0.25;
}

const square = (x: number, y: number, size: number): Outline => ({
  path: [
    {
      closed: true,
      points: [
        { x, y },
        { x: x + size, y },
        { x: x + size, y: y + size },
        { x, y: y + size },
      ],
    },
  ],
  fillRule: 'nonzero',
});

/** A circle, from the ellipse shape, put at cx, cy in pixels. */
const circle = (cx: number, cy: number, r: number): Outline => ({
  path: shapePath(
    { shape: 'ellipse', points: 5, depth: 50, radius: 0 },
    { width: 2 * r, height: 2 * r },
  ).map(({ closed, points }) => ({
    closed,
    points: points.map((point) => {
      const move = (p: PathXY) => ({
        x: cx - r + p.x * 2 * r,
        y: cy - r + p.y * 2 * r,
      });
      return {
        ...move(point),
        ...(point.in ? { in: move(point.in) } : {}),
        ...(point.out ? { out: move(point.out) } : {}),
      };
    }),
  })),
  fillRule: 'nonzero',
});

describe('combining outlines', () => {
  it('unites overlapping squares into one outline', () => {
    const result = combinePaths(lib, 'unite', [
      square(0, 0, 100),
      square(50, 50, 100),
    ]);
    expect(result).toHaveLength(1);
    expect(area(result)).toBeCloseTo(17500, -2);
  });

  it('subtracts the ones in front from the bottom one, leaving a hole', () => {
    const result = combinePaths(lib, 'subtract', [
      square(0, 0, 100),
      circle(50, 50, 20),
    ]);
    expect(result).toHaveLength(2);
    expect(area(result)).toBeCloseTo(10000 - Math.PI * 400, -2);
    // The hole keeps its curves: points with handles, not a polygon.
    expect(result.some(({ points }) => points.some((p) => p.in || p.out))).toBe(
      true,
    );
  });

  it('keeps what all of them share, or nothing when they do not meet', () => {
    const shared = combinePaths(lib, 'intersect', [
      square(0, 0, 100),
      square(50, 50, 100),
      square(75, 0, 100),
    ]);
    expect(area(shared)).toBeCloseTo(25 * 50, -2);
    expect(
      combinePaths(lib, 'intersect', [square(0, 0, 10), square(50, 50, 10)]),
    ).toEqual([]);
  });

  it('excludes the overlap', () => {
    const result = combinePaths(lib, 'exclude', [
      square(0, 0, 100),
      square(50, 50, 100),
    ]);
    expect(area(result)).toBeCloseTo(15000, -2);
  });

  it('respects an even-odd hole in what it is given', () => {
    const ring: Outline = {
      path: [...square(0, 0, 100).path, ...square(25, 25, 50).path],
      fillRule: 'evenodd',
    };
    const result = combinePaths(lib, 'unite', [ring, square(200, 0, 10)]);
    expect(area(result)).toBeCloseTo(10000 - 2500 + 100, -2);
  });
});

describe('the Knife', () => {
  it('cuts a shape along a line into its pieces, as much as it was', () => {
    const [pieces] = knife(
      lib,
      [square(0, 0, 100)],
      [
        { x: -10, y: 30 },
        { x: 50, y: 50 },
        { x: 110, y: 70 },
      ],
    );
    expect(pieces).toHaveLength(2);
    const areas = pieces.map(area).sort((a, b) => a - b);
    // Counted on a half-pixel grid, which loses a little along the cut.
    expect(areas[0] + areas[1]).toBeCloseTo(10_000, -2);
    expect(areas[0]).toBeCloseTo(5_000, -2);
  });

  it('cuts a ring through both sides into two, its hole kept apart', () => {
    const ring: Outline = {
      path: [...square(0, 0, 100).path, ...square(30, 30, 40).path],
      fillRule: 'evenodd',
    };
    const [pieces] = knife(
      lib,
      [ring],
      [
        { x: 50, y: -10 },
        { x: 50, y: 110 },
      ],
    );
    expect(pieces).toHaveLength(2);
    expect(pieces.map(area).reduce((a, b) => a + b)).toBeCloseTo(8_400, -1);
  });

  it('leaves a shape it doesn’t cut through as it was', () => {
    const shape = square(0, 0, 100);
    const [into, past] = knife(
      lib,
      [shape, square(200, 0, 50)],
      [
        { x: -10, y: 50 },
        { x: 40, y: 50 },
      ],
    );
    expect(into).toEqual([shape.path]);
    expect(past).toHaveLength(1);
  });
});

describe('where two cross (Intertwine)', () => {
  /** A square ring `size` across, 10 wide. */
  const ring = (x: number, y: number, size: number): Outline => ({
    path: [
      ...square(x, y, size).path,
      ...square(x + 10, y + 10, size - 20).path,
    ],
    fillRule: 'evenodd',
  });
  // They cross twice: at 90–100 × 40–50 and at 60–70 × 90–100.
  const a = ring(0, 0, 100);
  const b = ring(60, 40, 100);

  it('finds the outlines that hold a point', () => {
    expect(outlinesAt(lib, [a, b], { x: 95, y: 45 })).toEqual([0, 1]);
    expect(outlinesAt(lib, [a, b], { x: 5, y: 5 })).toEqual([0]);
    // In both rings' holes.
    expect(outlinesAt(lib, [a, b], { x: 80, y: 70 })).toEqual([]);
  });

  it('gives the one crossing a point is in, grown to hide its edge', () => {
    const exact = overlapAt(lib, a, b, { x: 95, y: 45 }, 0);
    expect(area(exact ?? [])).toBeCloseTo(100, -1);
    const grown = overlapAt(lib, a, b, { x: 95, y: 45 }) ?? [];
    // 12 × 12 with round corners.
    expect(area(grown)).toBeGreaterThan(135);
    expect(area(grown)).toBeLessThan(145);
    // Not the other crossing.
    expect(
      outlinesAt(lib, [{ path: grown, fillRule: 'nonzero' }], { x: 65, y: 95 }),
    ).toEqual([]);
    expect(overlapAt(lib, a, b, { x: 50, y: 50 })).toBeNull();
  });
});
