import { describe, expect, it } from 'vitest';

import { strokeBands } from '../../../src/core/paint/stroke-gradient';
import {
  variableStroke,
  type WidthPoint,
  widthAt,
  widthShare,
} from '../../../src/core/path/variable-stroke';
import type { PathData } from '../../../src/core/path/vector-path';
import {
  edgePlaces,
  linesOf,
  nearestOnLines,
  placeOnLine,
  pointsOfProfile,
  widthEdges,
  withWidthAt,
  withWidthPoint,
} from '../../../src/core/path/width-edit';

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

describe('one side of a line alone', () => {
  const LINE: PathData = [
    {
      closed: false,
      points: [
        { x: 0, y: 50 },
        { x: 200, y: 50 },
      ],
    },
  ];
  const lines = linesOf(LINE);
  const places = edgePlaces(lines, 2);
  /** Its edge on each side, how far from the line all along it. */
  const edges = (points: readonly WidthPoint[]) =>
    widthEdges(places, 10, points).map((edge) =>
      edge.map(({ y }) => Math.round((y - 50) * 1e6) / 1e6),
    );
  const start = [
    { at: 20, width: 100 },
    { at: 50, width: 160 },
    { at: 80, width: 40 },
  ];

  it('is made wider, and the other’s edge stays where it is all along', () => {
    const [one, other] = edges(start);
    for (const change of [{ one: 200 }, { one: 0 }]) {
      const [nowOne, nowOther] = edges(withWidthAt(start, 1, change));
      expect(nowOther).toEqual(other);
      expect(nowOne).not.toEqual(one);
    }
    const [nowOne, nowOther] = edges(withWidthAt(start, 1, { other: 150 }));
    expect(nowOne).toEqual(one);
    expect(nowOther).not.toEqual(other);
  });

  it('keeps its share as both are made wider, and is said no more once they are the same', () => {
    const [, leans] = withWidthAt(start, 1, { one: 40 });
    expect(leans).toEqual({ at: 50, width: 120, one: 40 });
    const [, wider] = withWidthAt([start[0], leans], 1, { width: 240 });
    expect(wider).toEqual({ at: 50, width: 240, one: 80 });
    const [, even] = withWidthAt([start[0], leans], 1, { one: 80 });
    expect(even).toEqual({ at: 50, width: 160 });
  });

  it('is what a place put in between has, so nothing moves', () => {
    const leaning = withWidthAt(start, 1, { one: 200 });
    const { points } = withWidthPoint(leaning, 80);
    expect(points).toEqual(leaning);
    const put = withWidthPoint(leaning, 50.0001, { near: 1 });
    expect(put.points).toEqual(leaning);
    const more = withWidthPoint(leaning, 35);
    const [, added] = more.points;
    // Half way between 50 and 200, half way along.
    expect(added.one).toBeCloseTo((50 + 200) / 2, 1);
  });

  it('is drawn so: the outline of a straight line goes as far as its sides say, its ends too', () => {
    const points = [{ at: 0, width: 200, one: 150 }];
    for (const cap of ['butt', 'square', 'round'] as const) {
      const ys = variableStroke(LINE, 10, widthShare('custom', points), cap)
        .flatMap((piece) => piece.points)
        .map(({ y }) => y);
      expect(Math.max(...ys)).toBeCloseTo(65, 5);
      expect(Math.min(...ys)).toBeCloseTo(45, 5);
    }
    for (const mode of ['along', 'across'] as const) {
      const ys = strokeBands(LINE, 10, mode, widthShare('custom', points))
        .flatMap(({ path }) => path)
        .flatMap((piece) => piece.points)
        .map(({ y }) => y);
      expect(Math.max(...ys)).toBeCloseTo(65, 5);
      expect(Math.min(...ys)).toBeCloseTo(45, 5);
    }
  });
});
