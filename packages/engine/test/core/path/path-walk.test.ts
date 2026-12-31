import { describe, expect, it } from 'vitest';

import {
  nearestAlong,
  polylineOf,
  walkPath,
} from '../../../src/core/path/path-walk';
import { bendPath, type PathData } from '../../../src/core/path/vector-path';

const K = 0.5522847498;

/** A circle of radius r about (0, 0), clockwise from its top, as four curves. */
const circle = (r: number): PathData => [
  {
    closed: true,
    points: [
      { x: 0, y: -r, in: { x: -K * r, y: -r }, out: { x: K * r, y: -r } },
      { x: r, y: 0, in: { x: r, y: -K * r }, out: { x: r, y: K * r } },
      { x: 0, y: r, in: { x: K * r, y: r }, out: { x: -K * r, y: r } },
      { x: -r, y: 0, in: { x: -r, y: K * r }, out: { x: -r, y: -K * r } },
    ],
  },
];

describe('walking a path', () => {
  it('goes along a straight line, and on past its ends', () => {
    const walk = walkPath([
      {
        closed: false,
        points: [
          { x: 0, y: 0 },
          { x: 30, y: 40 },
        ],
      },
    ]);
    expect(walk?.length).toBeCloseTo(50, 9);
    const half = walk?.at(25);
    expect(half?.x).toBeCloseTo(15, 9);
    expect(half?.y).toBeCloseTo(20, 9);
    expect(half?.angle).toBeCloseTo(Math.atan2(4, 3), 9);
    expect(walk?.at(60).x).toBeCloseTo(36, 9);
    expect(walk?.at(-10).y).toBeCloseTo(-8, 9);
  });

  it('turns at once at a corner', () => {
    const walk = walkPath([
      {
        closed: false,
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
          { x: 10, y: 10 },
        ],
      },
    ]);
    expect(walk?.at(9).angle).toBeCloseTo(0, 9);
    expect(walk?.at(11).angle).toBeCloseTo(Math.PI / 2, 9);
  });

  it('follows a curve: a circle’s length and its way round', () => {
    const walk = walkPath(circle(100), (point) => point);
    const length = walk?.length ?? 0;
    expect(walk?.closed).toBe(true);
    expect(Math.abs(length - 2 * Math.PI * 100)).toBeLessThan(1);
    // A quarter of the way round, clockwise from the top: the right side, going down.
    const quarter = walk?.at(length / 4);
    expect(quarter?.x).toBeCloseTo(100, 0);
    expect(quarter?.angle).toBeCloseTo(Math.PI / 2, 1);
    // Around and around.
    expect(walk?.at(length * 1.25).x).toBeCloseTo(100, 0);
  });

  it('skips parts without a length', () => {
    expect(walkPath([{ closed: false, points: [{ x: 1, y: 1 }] }])).toBeNull();
  });
});

describe('bending a path', () => {
  it('keeps a path a map leaves as it is, and closes as it was', () => {
    const bent = bendPath(circle(50), (point) => point, 10);
    expect(bent[0].closed).toBe(true);
    for (const point of bent[0].points) {
      expect(Math.hypot(point.x, point.y)).toBeCloseTo(50, 0);
    }
  });

  it('bends straight lines into curves', () => {
    const square: PathData = [
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 100 },
          { x: 0, y: 100 },
        ],
      },
    ];
    // An arch: the middle lifts.
    const lift = (point: { x: number; y: number }) => ({
      x: point.x,
      y: point.y - 20 * (1 - ((point.x - 50) / 50) ** 2),
    });
    const bent = bendPath(square, lift, 10);
    const top = bent[0].points.filter((point) => point.y < 1);
    // Cut into pieces, every point on the bent edge.
    expect(top.length).toBeGreaterThan(5);
    for (const point of top) {
      expect(point.y).toBeCloseTo(lift({ x: point.x, y: 0 }).y, 6);
    }
    expect(bent[0].points.every((point) => point.in && point.out)).toBe(true);
  });
});

describe('the place on a line nearest a point', () => {
  const line = polylineOf({
    closed: true,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
      { x: 0, y: 50 },
    ],
  });
  if (!line) throw new Error('no line');

  it('is how far along it is, and how far off the point', () => {
    expect(nearestAlong(line, 30, -4)).toEqual({ along: 30, off: 4 });
    expect(nearestAlong(line, 103, 20)).toEqual({ along: 120, off: 3 });
    // On its last side, back to its first point.
    expect(nearestAlong(line, -2, 10)).toEqual({ along: 290, off: 2 });
  });

  it('is a corner for a point beyond one', () => {
    expect(nearestAlong(line, 103, -4)).toEqual({ along: 100, off: 5 });
  });
});
