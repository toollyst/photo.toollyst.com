import { describe, expect, it } from 'vitest';

import { type WidthPoint, widthAt } from '../../src/core/variable-stroke';
import type { PathData } from '../../src/core/vector-path';
import {
  edgePlaces,
  linesOf,
  nearestOnLines,
  placeOnLine,
  pointsOfProfile,
  widthEdges,
  withWidthAt,
  withWidthPoint,
} from '../../src/core/width-edit';

/** A corner: 100 px right, then 100 px down. */
const CORNER: PathData = [
  {
    closed: false,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ],
  },
];

describe('changing a line’s width by hand', () => {
  it('finds where along the line a hand is, and how far off', () => {
    const lines = linesOf(CORNER);
    expect(nearestOnLines(lines, { x: 50, y: -12 })).toMatchObject({
      part: 0,
      at: 25,
      point: { x: 50, y: 0 },
      away: 12,
    });
    expect(nearestOnLines(lines, { x: 130, y: 60 })).toMatchObject({
      at: 80,
      away: 30,
    });
    // Past an end, it is the end.
    expect(nearestOnLines(lines, { x: 100, y: 140 })?.at).toBe(100);
    expect(nearestOnLines(linesOf([]), { x: 0, y: 0 })).toBeNull();
  });

  it('gives the place back from how far along it is', () => {
    const [line] = linesOf(CORNER);
    if (!line) throw new Error('No line.');
    const { point } = placeOnLine(line, 0, 80);
    expect(point.x).toBeCloseTo(100);
    expect(point.y).toBeCloseTo(60);
    expect(placeOnLine(line, 0, 100).point.y).toBeCloseTo(100);
  });

  it('puts a point in without the line changing at it, once', () => {
    const points: WidthPoint[] = [
      { at: 0, width: 0 },
      { at: 100, width: 200 },
    ];
    const { points: more, index } = withWidthPoint(points, 50);
    expect(index).toBe(1);
    expect(more[1]).toEqual({ at: 50, width: 100 });
    expect(withWidthPoint(more, 51, { near: 2 })).toEqual({
      points: more,
      index: 1,
    });
    // On an even line it is as wide as the line.
    expect(withWidthPoint([], 30).points).toEqual([{ at: 30, width: 100 }]);
  });

  it('puts places as far off as it reaches, which hold the line as it was', () => {
    const { points, index } = withWidthPoint([], 50, { reach: 20 });
    expect(points.map(({ at }) => at)).toEqual([30, 50, 70]);
    expect(index).toBe(1);
    const wider = withWidthAt(points, index, { width: 300 });
    expect(widthAt('custom', wider, 0.5)).toBe(3);
    expect(widthAt('custom', wider, 0.4)).toBeCloseTo(2);
    for (const t of [0, 0.3, 0.7, 1]) {
      expect(widthAt('custom', wider, t)).toBe(1);
    }
    // One within reach is what holds it on that side.
    expect(
      withWidthPoint(wider, 60, { reach: 20 }).points.map(({ at }) => at),
    ).toEqual([30, 50, 60, 70]);
    // Near an end it goes on over it: an end holds nothing.
    const end = withWidthPoint([], 10, { reach: 20 });
    expect(end).toMatchObject({ points: [{ at: 10 }, { at: 30 }], index: 0 });
    expect(
      widthAt('custom', withWidthAt(end.points, 0, { width: 300 }), 0),
    ).toBe(3);
  });

  it('goes on round a line without an end', () => {
    const { points } = withWidthPoint([], 10, { reach: 20, closed: true });
    expect(points.map(({ at }) => at)).toEqual([10, 30, 90]);
    const wider = withWidthAt(points, 0, { width: 300 });
    const at = (t: number) => widthAt('custom', wider, t, true);
    expect(at(0.1)).toBe(3);
    expect(at(0)).toBeCloseTo(2);
    expect(at(1)).toBeCloseTo(at(0));
    expect(at(0.9)).toBe(1);
    expect(at(0.5)).toBe(1);
    expect(
      withWidthPoint([], 80, { reach: 50, closed: true }).points.map(
        (point) => point.at,
      ),
    ).toEqual([30, 80]);
  });

  it('changes the width up to the points beside it and no further', () => {
    const points = [0, 40, 60, 100].map((at) => ({ at, width: 100 }));
    const wider = withWidthAt(points, 1, { width: 300 });
    expect(widthAt('custom', wider, 0.4)).toBe(3);
    expect(widthAt('custom', wider, 0.6)).toBe(1);
    expect(widthAt('custom', wider, 0.8)).toBe(1);
    // Nor does it pass them.
    expect(withWidthAt(points, 1, { at: 90 })[1].at).toBe(60);
    expect(withWidthAt(points, 1, { width: 9999 })[1].width).toBe(500);
  });

  it('goes on from a profile about as it was', () => {
    for (const profile of [
      'lens',
      'taper-start',
      'taper-end',
      'pinch',
    ] as const) {
      const points = pointsOfProfile(profile, []);
      for (const t of [0, 0.5, 1]) {
        expect(widthAt('custom', points, t)).toBeCloseTo(
          widthAt(profile, [], t),
          2,
        );
      }
    }
    expect(pointsOfProfile('uniform', [])).toEqual([]);
  });

  it('shows both edges of the line', () => {
    const [one, other] = widthEdges(
      edgePlaces(
        linesOf([{ closed: false, points: CORNER[0].points.slice(0, 2) }]),
        50,
      ),
      10,
      [
        { at: 0, width: 0 },
        { at: 100, width: 200 },
      ],
    );
    expect(one).toHaveLength(3);
    expect(one[0].y).toBeCloseTo(0);
    expect(Math.abs(one[2].y - other[2].y)).toBeCloseTo(20);
  });
});
