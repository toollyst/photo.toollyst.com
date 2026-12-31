import { describe, expect, test } from 'vitest';

import { alignedDashes } from '../../../src/core/path/dash-align';
import type { PathData, Subpath } from '../../../src/core/path/vector-path';

const line = (...points: [number, number][]): Subpath => ({
  closed: false,
  points: points.map(([x, y]) => ({ x, y })),
});

/** A piece's points, to a tenth of a pixel (lengths along a curve are measured, not exact). */
const at = (subpath: Subpath) =>
  subpath.points.map(({ x, y }) => [
    Math.round(x * 10) / 10,
    Math.round(y * 10) / 10,
  ]);

const ends = (subpath: Subpath) => {
  const points = at(subpath);
  return [points[0], points[points.length - 1]].map(([x, y]) => ({ x, y }));
};

describe('alignedDashes', () => {
  test('a straight line: whole patterns, half a dash at each end', () => {
    const pieces = alignedDashes([line([0, 0], [100, 0])], [10, 10]);
    expect(pieces).toHaveLength(6);
    expect(ends(pieces[0]).map((p) => p.x)).toEqual([0, 5]);
    expect(ends(pieces[1]).map((p) => p.x)).toEqual([15, 25]);
    expect(ends(pieces[5]).map((p) => p.x)).toEqual([95, 100]);
  });

  test('stretched to fit, and a dash across every corner', () => {
    // An L: 100 across, then 45 down (two patterns of 22.5).
    const pieces = alignedDashes([line([0, 0], [100, 0], [100, 45])], [10, 10]);
    // 6 on the first leg, 3 on the second, one shared at the corner.
    expect(pieces).toHaveLength(8);
    const corner = pieces[5];
    expect(at(corner)).toEqual([
      [95, 0],
      [100, 0],
      [100, 5.6],
    ]);
    expect(ends(pieces[7]).map((p) => p.y)).toEqual([39.4, 45]);
  });

  test('a closed box: every corner a dash, no seam', () => {
    const box: PathData = [
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 60 },
          { x: 0, y: 60 },
        ],
      },
    ];
    const pieces = alignedDashes(box, [10, 10]);
    // 5 patterns a long side, 3 a short: 16 dashes, 4 of them corners.
    expect(pieces).toHaveLength(16);
    const turning = pieces.filter((piece) => piece.points.length === 3);
    expect(turning.map((piece) => at(piece)[1])).toEqual([
      [0, 0],
      [100, 0],
      [100, 60],
      [0, 60],
    ]);
  });

  test('a curve with no corners fits round evenly; dots stay dots', () => {
    const k = 0.5523 * 50;
    const circle: PathData = [
      {
        closed: true,
        points: [
          { x: 50, y: 0, in: { x: 50 - k, y: 0 }, out: { x: 50 + k, y: 0 } },
          {
            x: 100,
            y: 50,
            in: { x: 100, y: 50 - k },
            out: { x: 100, y: 50 + k },
          },
          {
            x: 50,
            y: 100,
            in: { x: 50 + k, y: 100 },
            out: { x: 50 - k, y: 100 },
          },
          { x: 0, y: 50, in: { x: 0, y: 50 + k }, out: { x: 0, y: 50 - k } },
        ],
      },
    ];
    // About 314 round: 16 patterns of about 19.6.
    expect(alignedDashes(circle, [10, 10])).toHaveLength(16);
    const dots = alignedDashes([line([0, 0], [100, 0])], [0.001, 20]);
    expect(dots).toHaveLength(6);
    expect(dots[2].points[0].x).toBeCloseTo(40, 1);
  });
});
