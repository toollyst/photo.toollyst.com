import { describe, expect, test } from 'vitest';

import {
  cubicAt,
  segmentCount,
  segmentOf,
} from '../../src/core/path/path-edit';
import { matchPaths } from '../../src/core/path/path-match';
import { polylineOf, walkLine } from '../../src/core/path/path-walk';
import type {
  PathData,
  PathPoint,
  Subpath,
} from '../../src/core/path/vector-path';
import { ellipsePath, rectPath } from '../../src/svg/import/geometry';

const star = (points: number, r = 0.5, inner = 0.2): PathData => [
  {
    closed: true,
    points: Array.from({ length: points * 2 }, (_, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI) / points;
      const reach = i % 2 ? inner : r;
      return {
        x: 0.5 + Math.cos(angle) * reach,
        y: 0.5 + Math.sin(angle) * reach,
      };
    }),
  },
];
const circle = ellipsePath(0.5, 0.5, 0.5, 0.5);

/** Places evenly along, from its first point. */
const along = (subpath: Subpath, count = 200) => {
  const line = polylineOf(subpath);
  if (!line) throw new Error('no line');
  const walk = walkLine(line);
  return Array.from({ length: count }, (_, i) =>
    walk.at((walk.length * i) / count),
  );
};
/** How far the farthest place on one is from the other. */
const farthest = (a: Subpath, b: Subpath) => {
  const other = along(b, 2000);
  return Math.max(
    ...along(a).map(({ x, y }) =>
      Math.min(...other.map((p) => Math.hypot(p.x - x, p.y - y))),
    ),
  );
};
const half = (a: PathPoint, b: PathPoint): PathPoint => {
  const mid = (p: { x: number; y: number }, q: { x: number; y: number }) => ({
    x: (p.x + q.x) / 2,
    y: (p.y + q.y) / 2,
  });
  return {
    ...mid(a, b),
    in: mid(a.in ?? a, b.in ?? b),
    out: mid(a.out ?? a, b.out ?? b),
  };
};
/** Whether an outline crosses itself. */
const crosses = (subpath: Subpath) => {
  const at = Array.from({ length: segmentCount(subpath) }, (_, i) =>
    Array.from({ length: 8 }, (_, k) =>
      // biome-ignore lint/style/noNonNullAssertion: within its segments
      cubicAt(segmentOf(subpath, i)!, k / 8),
    ),
  ).flat();
  const side = (a: PathPoint, b: PathPoint, c: PathPoint) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  for (let i = 0; i < at.length; i++) {
    for (let j = i + 2; j < at.length; j++) {
      if (i === 0 && j === at.length - 1) continue;
      const [a, b] = [at[i], at[i + 1]];
      const [c, d] = [at[j], at[(j + 1) % at.length]];
      if (
        side(a, b, c) * side(a, b, d) < -1e-12 &&
        side(c, d, a) * side(c, d, b) < -1e-12
      ) {
        return true;
      }
    }
  }
  return false;
};

describe('two paths given the same points', () => {
  test.each([
    ['a star and a circle', star(5), circle],
    ['a circle and a star of many', circle, star(24)],
    ['a square and a star', rectPath(0, 0, 1, 1, 0, 0), star(7)],
    [
      'a triangle turned the other way',
      star(3, 0.5, 0.25).map((s) => ({
        ...s,
        points: [...s.points].reverse(),
      })),
      circle,
    ],
  ])('%s draw what they did and ease without crossing', (_name, a, b) => {
    const both = matchPaths(a, b);
    if (!both) throw new Error('no match');
    const [[p], [q]] = both;
    expect(p.points).toHaveLength(q.points.length);
    expect(p.points).toHaveLength(
      Math.max(a[0].points.length, b[0].points.length),
    );
    expect(farthest(p, a[0])).toBeLessThan(0.002);
    expect(farthest(q, b[0])).toBeLessThan(0.002);
    const middle = {
      closed: true,
      points: p.points.map((point, i) => half(point, q.points[i])),
    };
    expect(crosses(middle)).toBe(false);
  });

  test('the points of a star stay points: each of the circle’s goes on one', () => {
    const both = matchPaths(circle, star(4));
    if (!both) throw new Error('no match');
    const [[p], [q]] = both;
    // The circle's four are on the star's tips, which are as far out.
    for (const at of circle[0].points) {
      const i = p.points.findIndex(
        ({ x, y }) => Math.hypot(x - at.x, y - at.y) < 1e-6,
      );
      expect(Math.hypot(q.points[i].x - 0.5, q.points[i].y - 0.5)).toBeCloseTo(
        0.5,
      );
    }
  });

  test('a hole one hasn’t closes up at its middle', () => {
    const ring = [...circle, ...ellipsePath(0.5, 0.5, 0.2, 0.2)];
    ring[1] = { ...ring[1], points: [...ring[1].points].reverse() };
    const both = matchPaths(ring, star(5));
    if (!both) throw new Error('no match');
    const [p, q] = both;
    expect(p).toHaveLength(2);
    expect(
      q[1].points.every(({ x, y }) => Math.hypot(x - 0.5, y - 0.5) < 1e-6),
    ).toBe(true);
  });

  test('an open one and a closed one: the closed one opens where it starts', () => {
    const line: PathData = [
      {
        closed: false,
        points: [
          { x: 0, y: 1 },
          { x: 1, y: 1 },
        ],
      },
    ];
    const both = matchPaths(line, circle);
    if (!both) throw new Error('no match');
    const [[p], [q]] = both;
    expect([p.closed, q.closed]).toEqual([false, false]);
    expect(p.points).toHaveLength(5);
    expect(farthest(q, circle[0])).toBeLessThan(0.002);
  });

  test('nothing to match is said', () => {
    expect(matchPaths([], circle)).toBeNull();
  });
});
