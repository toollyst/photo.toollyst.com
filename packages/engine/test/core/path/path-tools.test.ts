import { describe, expect, it } from 'vitest';
import {
  cubicAt,
  segmentCount,
  segmentOf,
} from '../../../src/core/path/path-edit';
import {
  erasePathAlong,
  smoothPathAlong,
} from '../../../src/core/path/path-tools';
import type { PathData, Subpath } from '../../../src/core/path/vector-path';

const square: Subpath = {
  closed: true,
  points: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ],
};

const line: Subpath = {
  closed: false,
  points: [
    { x: 0, y: 50 },
    { x: 200, y: 50 },
  ],
};

/** Every point drawn along a path, about every 1/32 of each segment. */
const drawn = (path: PathData) =>
  path.flatMap((subpath) =>
    Array.from({ length: segmentCount(subpath) }, (_, i) => {
      const curve = segmentOf(subpath, i);
      return curve
        ? Array.from({ length: 33 }, (_, k) => cubicAt(curve, k / 32))
        : [];
    }).flat(),
  );

describe('the Path Eraser', () => {
  it('cuts a gap out of an open line, leaving two pieces', () => {
    const erased = erasePathAlong(
      [line],
      [
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ],
      10,
    );
    expect(erased).toHaveLength(2);
    const [left, right] = erased as PathData;
    expect(left.points.at(-1)?.x).toBeCloseTo(90, 3);
    expect(right.points[0].x).toBeCloseTo(110, 3);
    expect(
      drawn(erased as PathData).every((p) => Math.abs(p.x - 100) >= 9.99),
    ).toBe(true);
  });

  it('opens a closed square where it passes, the rest one piece', () => {
    const erased = erasePathAlong(
      [square],
      [
        { x: 50, y: -20 },
        { x: 50, y: 20 },
      ],
      5,
    ) as PathData;
    expect(erased).toHaveLength(1);
    const [piece] = erased;
    expect(piece.closed).toBe(false);
    // From x 55 on the top round the square to x 45.
    expect(piece.points[0]).toMatchObject({ y: 0 });
    expect(piece.points[0].x).toBeCloseTo(55, 3);
    expect(piece.points.at(-1)?.x).toBeCloseTo(45, 3);
    expect(piece.points).toHaveLength(6);
  });

  it('cuts a curve where the curve is, keeping its shape', () => {
    const arc: Subpath = {
      closed: false,
      points: [
        { x: 0, y: 0, out: { x: 0, y: 55.23 } },
        { x: 100, y: 100, in: { x: 44.77, y: 100 } },
      ],
    };
    const erased = erasePathAlong(
      [arc],
      [{ x: 29.3, y: 70.7 }],
      10,
    ) as PathData;
    expect(erased).toHaveLength(2);
    for (const p of drawn(erased)) {
      // Still on the circle round (100, 0).
      expect(Math.hypot(p.x - 100, p.y)).toBeCloseTo(100, 0);
      expect(Math.hypot(p.x - 29.3, p.y - 70.7)).toBeGreaterThan(9.9);
    }
  });

  it('touches nothing it does not pass, and takes all it covers', () => {
    expect(erasePathAlong([line], [{ x: 0, y: 0 }], 10)).toBeNull();
    expect(
      erasePathAlong(
        [line],
        [
          { x: -10, y: 50 },
          { x: 210, y: 50 },
        ],
        5,
      ),
    ).toEqual([]);
  });
});

describe('the Smooth tool', () => {
  /** A jagged line: a small zigzag along y 50. */
  const jagged: Subpath = {
    closed: false,
    points: Array.from({ length: 21 }, (_, i) => ({
      x: i * 10,
      y: 50 + (i % 2 ? 1.5 : -1.5),
    })),
  };

  it('takes out the points it passes over that the curve can lose', () => {
    const drag = [
      { x: 40, y: 50 },
      { x: 160, y: 50 },
    ];
    const smoothed = smoothPathAlong([jagged], drag, 10, 4) as PathData;
    const [after] = smoothed;
    expect(after.points.length).toBeLessThan(jagged.points.length - 6);
    // The ends and the points out of its reach stay.
    expect(after.points[0]).toMatchObject({ x: 0 });
    expect(after.points.at(-1)).toMatchObject({ x: 200 });
    expect(after.points.some((p) => p.x === 10)).toBe(true);
    // Close to where it ran.
    for (const p of drawn(smoothed)) expect(Math.abs(p.y - 50)).toBeLessThan(6);
  });

  it('keeps a corner it cannot lose without moving the curve, made smooth', () => {
    const vee: Subpath = {
      closed: false,
      points: [
        { x: 0, y: 0 },
        { x: 50, y: 80 },
        { x: 100, y: 0 },
      ],
    };
    const [after] = smoothPathAlong(
      [vee],
      [{ x: 50, y: 80 }],
      10,
      1,
    ) as PathData;
    expect(after.points).toHaveLength(3);
    expect(after.points[1].in && after.points[1].out).toBeTruthy();
    expect(smoothPathAlong([vee], [{ x: 50, y: 200 }], 10, 1)).toBeNull();
  });
});
