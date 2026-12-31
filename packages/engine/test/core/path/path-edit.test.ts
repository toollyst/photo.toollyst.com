import { describe, expect, it } from 'vitest';

import {
  addMidpoints,
  addPoint,
  cubicAt,
  cutPath,
  deletePoint,
  extendSubpath,
  joinEnds,
  movePoints,
  nearestOnPath,
  openEnds,
  reversePath,
  segmentOf,
  setPointSmooth,
  setSubpathClosed,
} from '../../../src/core/path/path-edit';
import type { PathData, PathXY } from '../../../src/core/path/vector-path';
import { flatten } from '../flatten';

/** An S curve: two curved segments through three points. */
const S: PathData = [
  {
    closed: false,
    points: [
      { x: 0, y: 0, out: { x: 0.2, y: -0.3 } },
      { x: 0.5, y: 0.5, in: { x: 0.3, y: 0.3 }, out: { x: 0.7, y: 0.7 } },
      { x: 1, y: 1, in: { x: 0.8, y: 1.3 } },
    ],
  },
];

const SQUARE: PathData = [
  {
    closed: true,
    points: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
  },
];

/** The farthest any point of `a` drawn is from `b` drawn: how far apart two paths look. */
function apart(a: PathData, b: PathData) {
  const pa = flatten(a).flat();
  const pb = flatten(b).flat();
  const near = (p: PathXY) =>
    Math.min(...pb.map((q) => Math.hypot(p.x - q.x, p.y - q.y)));
  return Math.max(...pa.map(near));
}

describe('adding a point', () => {
  it('splits a curve where it is, so it draws the same', () => {
    const added = addPoint(S, 0, 0, 0.4) as PathData;
    expect(added[0].points).toHaveLength(4);
    const curve = segmentOf(S[0], 0);
    const at = cubicAt(curve as never, 0.4);
    expect(added[0].points[1].x).toBeCloseTo(at.x, 9);
    expect(added[0].points[1].y).toBeCloseTo(at.y, 9);
    // Each half runs along its part of the curve exactly.
    const first = segmentOf(added[0], 0) as never;
    const second = segmentOf(added[0], 1) as never;
    for (const s of [0.1, 0.5, 0.9]) {
      const a = cubicAt(first, s);
      const b = cubicAt(curve as never, 0.4 * s);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-9);
      const c = cubicAt(second, s);
      const d = cubicAt(curve as never, 0.4 + 0.6 * s);
      expect(Math.hypot(c.x - d.x, c.y - d.y)).toBeLessThan(1e-9);
    }
  });

  it('puts a corner on a straight segment', () => {
    const added = addPoint(SQUARE, 0, 3, 0.5) as PathData;
    expect(added[0].points).toHaveLength(5);
    expect(added[0].points[4]).toEqual({ x: 0, y: 0.5 });
  });

  it('finds where a click is closest on the path', () => {
    const hit = nearestOnPath(SQUARE, { x: 0.5, y: 1.02 });
    expect(hit).toMatchObject({ subpath: 0, segment: 2 });
    expect(hit?.t).toBeCloseTo(0.5, 3);
    expect(hit?.distance).toBeCloseTo(0.02, 3);
  });
});

describe('Add Anchor Points and Average', () => {
  it('puts a point in the middle of every segment, drawing the same', () => {
    const square = addMidpoints(SQUARE);
    expect(square[0].points.map(({ x, y }) => [x, y])).toEqual([
      [0, 0],
      [0.5, 0],
      [1, 0],
      [1, 0.5],
      [1, 1],
      [0.5, 1],
      [0, 1],
      [0, 0.5],
    ]);
    const s = addMidpoints(S);
    expect(s[0].points).toHaveLength(5);
    // Each half runs along its half of the curve exactly.
    for (const segment of [0, 1]) {
      const curve = segmentOf(S[0], segment) as never;
      for (const half of [0, 1]) {
        const part = segmentOf(s[0], segment * 2 + half) as never;
        for (const t of [0.2, 0.7]) {
          const a = cubicAt(part, t);
          const b = cubicAt(curve, (half + t) / 2);
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-9);
        }
      }
    }
  });

  it('moves points to a place, their handles with them', () => {
    const moved = movePoints(S, [{ subpath: 0, point: 1 }], { y: 0.2 });
    const [, middle] = moved[0].points;
    expect([middle.x, middle.y]).toEqual([0.5, 0.2]);
    expect(middle.in?.x).toBeCloseTo(0.3, 9);
    expect(middle.in?.y).toBeCloseTo(0, 9);
    expect(middle.out?.x).toBeCloseTo(0.7, 9);
    expect(middle.out?.y).toBeCloseTo(0.4, 9);
    // The others as they were, a point without handles still without.
    const corner = movePoints(SQUARE, [{ subpath: 0, point: 2 }], { x: 0.5 });
    expect(corner[0].points[2]).toEqual({ x: 0.5, y: 1 });
    expect(corner[0].points[0]).toBe(SQUARE[0].points[0]);
  });
});

describe('deleting a point', () => {
  it('keeps the curve close where two curves meet', () => {
    const finer = addPoint(S, 0, 1, 0.5) as PathData;
    const deleted = deletePoint(finer, 0, 2) as PathData;
    expect(deleted[0].points).toHaveLength(3);
    // The one curve that replaces the two stays near the line they drew.
    expect(apart(deleted, S)).toBeLessThan(0.02);
  });

  it('keeps straight sides straight', () => {
    const deleted = deletePoint(SQUARE, 0, 1) as PathData;
    expect(deleted[0].points).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ]);
  });

  it('takes an open path’s end with the curve handle past it', () => {
    const deleted = deletePoint(S, 0, 0) as PathData;
    expect(deleted[0].points[0].in).toBeUndefined();
    expect(deleted[0].points).toHaveLength(2);
  });

  it('takes a subpath too small to draw, or says there is nothing left', () => {
    const two: PathData = [
      {
        closed: false,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      },
      ...SQUARE,
    ];
    expect(deletePoint(two, 0, 0)).toEqual(SQUARE);
    expect(deletePoint([two[0]], 0, 1)).toBeNull();
  });
});

describe('cutting', () => {
  it('opens a closed subpath at a point', () => {
    const cut = cutPath(SQUARE, 0, 2) as PathData;
    expect(cut).toHaveLength(1);
    expect(cut[0].closed).toBe(false);
    expect(cut[0].points.map(({ x, y }) => [x, y])).toEqual([
      [1, 1],
      [0, 1],
      [0, 0],
      [1, 0],
      [1, 1],
    ]);
  });

  it('splits an open subpath in two that meet there', () => {
    const cut = cutPath(S, 0, 1) as PathData;
    expect(cut).toHaveLength(2);
    expect(cut[0].points.at(-1)).toEqual({
      x: 0.5,
      y: 0.5,
      in: { x: 0.3, y: 0.3 },
    });
    expect(cut[1].points[0]).toEqual({
      x: 0.5,
      y: 0.5,
      out: { x: 0.7, y: 0.7 },
    });
    expect(cutPath(S, 0, 0)).toBeNull();
  });
});

describe('joining, reversing, closing', () => {
  it('closes a subpath by joining its own ends', () => {
    const open = setSubpathClosed(SQUARE, 0, false) as PathData;
    expect(open[0].closed).toBe(false);
    const closed = joinEnds(
      open,
      { subpath: 0, end: 'end' },
      { subpath: 0, end: 'start' },
    ) as PathData;
    expect(closed[0]).toEqual(SQUARE[0]);
  });

  it('merges ends that meet into one point', () => {
    const cut = cutPath(S, 0, 1) as PathData;
    const joined = joinEnds(
      cut,
      { subpath: 0, end: 'end' },
      { subpath: 1, end: 'start' },
    ) as PathData;
    expect(joined).toEqual(S);
  });

  it('joins two paths end to end, turning one round when needed', () => {
    const a: PathData = [
      {
        closed: false,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
      },
    ];
    const b: PathData = [
      {
        closed: false,
        points: [
          { x: 3, y: 0 },
          { x: 2, y: 0 },
        ],
      },
    ];
    const joined = joinEnds(
      [...a, ...b],
      { subpath: 0, end: 'end' },
      { subpath: 1, end: 'end' },
    ) as PathData;
    expect(joined).toHaveLength(1);
    expect(joined[0].points.map((p) => p.x)).toEqual([0, 1, 2, 3]);
    expect(
      joinEnds(
        SQUARE,
        { subpath: 0, end: 'end' },
        { subpath: 0, end: 'start' },
      ),
    ).toBeNull();
  });

  it('reverses a path and back', () => {
    const reversed = reversePath(S) as PathData;
    expect(reversed[0].points[0]).toEqual({
      x: 1,
      y: 1,
      out: { x: 0.8, y: 1.3 },
    });
    expect(apart(reversed, S)).toBeLessThan(1e-9);
    expect(reversePath(reversed)).toEqual(S);
  });

  it('carries an open path on from either end, as the pen does', () => {
    expect(openEnds(S).map(({ end }) => end)).toEqual(['start', 'end']);
    const longer = extendSubpath(S, 0, 'end', [
      { x: 1, y: 1, in: { x: 0.8, y: 1.3 } },
      { x: 2, y: 1 },
    ]) as PathData;
    expect(longer[0].points).toHaveLength(4);
    expect(longer[0].points[3]).toEqual({ x: 2, y: 1 });
    const before = extendSubpath(
      S,
      0,
      'start',
      [
        { x: 0, y: 0 },
        { x: -1, y: 0 },
      ],
      true,
    ) as PathData;
    expect(before[0].closed).toBe(true);
    expect(before[0].points.at(-1)).toEqual({ x: -1, y: 0 });
  });

  it('makes a point a corner, and smooth again with its handles in one line', () => {
    const corner = setPointSmooth(S, 0, 1, false) as PathData;
    expect(corner[0].points[1]).toEqual({ x: 0.5, y: 0.5 });
    expect(setPointSmooth(corner, 0, 1, false)).toBeNull();
    // From the point before to the point after, a third of the way each side.
    const smooth = setPointSmooth(corner, 0, 1, true) as PathData;
    const { in: handleIn, out } = smooth[0].points[1];
    expect(handleIn?.x).toBeCloseTo(
      0.5 - (Math.SQRT1_2 * Math.SQRT2 * 0.5) / 3,
    );
    expect(handleIn?.y).toBeCloseTo(handleIn?.x ?? 0);
    expect(out?.x).toBeCloseTo(1 - (handleIn?.x ?? 0));
    // Already smooth: nothing to do; an open end can't be.
    expect(setPointSmooth(S, 0, 1, true)).toBeNull();
    expect(setPointSmooth(S, 0, 0, true)).toBeNull();
  });

  it('turns a kinked point’s handles into one line, keeping their lengths', () => {
    const kinked: PathData = [
      {
        closed: true,
        points: [
          { x: 0, y: 0, in: { x: -1, y: 0 }, out: { x: 0, y: 2 } },
          { x: 3, y: 0 },
          { x: 0, y: 3 },
        ],
      },
    ];
    const made = setPointSmooth(kinked, 0, 0, true) as PathData;
    const { in: handleIn, out } = made[0].points[0];
    const d = { x: 1 / Math.SQRT2, y: 1 / Math.SQRT2 };
    expect(handleIn?.x).toBeCloseTo(-d.x);
    expect(handleIn?.y).toBeCloseTo(-d.y);
    expect(out?.x).toBeCloseTo(2 * d.x);
    expect(out?.y).toBeCloseTo(2 * d.y);
  });
});
