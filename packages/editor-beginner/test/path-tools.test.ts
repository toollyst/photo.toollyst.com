import type { PathData } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { drawnOf, lineThrough } from '../src/features/path-tools/lib/drawn';
import {
  endUnder,
  hitOn,
  shownHandles,
} from '../src/features/path-tools/lib/hit';
import { type Landing, land } from '../src/features/path-tools/lib/landing';
import { dotsD, lineD } from '../src/shared/lib/path-svg';

describe('what is drawn point by point', () => {
  test('comes to its points, one changed since, and closed as the last press came in', () => {
    const from = { stepId: 'a', subpath: 0, end: 'end' } as const;
    const pieces = [
      { add: { x: 0, y: 0 }, from },
      { add: { x: 1, y: 0 } },
      { put: 1, point: { x: 1, y: 1 } },
      { close: true, into: { x: 0, y: 0.5 } },
    ];
    expect(drawnOf(pieces)).toEqual({
      points: [
        { x: 0, y: 0, in: { x: 0, y: 0.5 } },
        { x: 1, y: 1 },
      ],
      from,
      closed: true,
    });
    expect(drawnOf(pieces.slice(0, 3)).closed).toBe(false);
  });

  test('goes smoothly through places, or straight where there are no handles', () => {
    const places = [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 20, y: 0 },
    ];
    expect(lineThrough('pen', places, false).points[1].out).toBeUndefined();
    const { points } = lineThrough('curvature', places, false);
    expect(points[1].out?.y).toBeCloseTo(10);
  });
});

/** A square whose top right is a curve. */
const PATH: PathData = [
  {
    closed: true,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0, in: { x: 80, y: 0 }, out: { x: 120, y: 0 } },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ],
  },
];

describe('what a press takes', () => {
  test('a point before the handle that lies on it, a handle only when it shows, else the line', () => {
    const handles = shownHandles(PATH, [{ subpath: 0, point: 1 }]);
    expect(handles).toHaveLength(2);
    expect(hitOn(PATH, { x: 101, y: 1 }, 8, handles)).toMatchObject({
      kind: 'point',
      place: { subpath: 0, point: 1 },
    });
    expect(hitOn(PATH, { x: 120, y: 2 }, 8, handles)).toMatchObject({
      kind: 'handle',
      part: 'out',
    });
    expect(hitOn(PATH, { x: 120, y: 12 }, 8, [])?.kind).not.toBe('handle');
    expect(hitOn(PATH, { x: 50, y: 103 }, 8, [])).toMatchObject({
      kind: 'line',
      segment: 2,
    });
    expect(hitOn(PATH, { x: 50, y: 50 }, 8, [])).toBeNull();
  });

  test('the handles of a neighbour that bend a line to the point picked show too', () => {
    const shown = shownHandles(PATH, [{ subpath: 0, point: 0 }]);
    expect(shown).toEqual([{ place: { subpath: 0, point: 1 }, part: 'in' }]);
  });

  test('an open end, never a closed path’s', () => {
    expect(endUnder(PATH, { x: 0, y: 0 }, 8)).toBeNull();
    const open = [{ ...PATH[0], closed: false }];
    expect(endUnder(open, { x: 3, y: 98 }, 8)?.end).toBe('end');
  });
});

test('a point lands on another path’s, on a guide or the grid, and else stays', () => {
  const landing: Landing = {
    points: [{ x: 10, y: 10 }],
    x: [50],
    y: [],
    slants: [{ x: 200, y: 200, angle: 45 }],
    grid: 0,
    outlines: [],
    zero: { x: 0, y: 0 },
  };
  expect(land({ x: 13, y: 12 }, landing, 6)).toEqual({ x: 10, y: 10 });
  expect(land({ x: 47, y: 80 }, landing, 6)).toEqual({ x: 50, y: 80 });
  expect(land({ x: 30, y: 60 }, landing, 6)).toEqual({ x: 30, y: 60 });
  // On a slant: the shortest way onto it.
  const { x, y } = land({ x: 104, y: 100 }, landing, 6);
  expect(x).toBeCloseTo(102, 6);
  expect(y).toBeCloseTo(102, 6);
  expect(land({ x: 47, y: 80 }, { ...landing, grid: 25 }, 6)).toEqual({
    x: 50,
    y: 75,
  });
});

test('a line drawn as SVG, whole, or only some of its segments', () => {
  const [square] = PATH;
  expect(lineD(square).match(/C/g)).toHaveLength(4);
  expect(lineD(square).endsWith('Z')).toBe(true);
  expect(lineD(square, 0, 3).match(/C/g)).toHaveLength(3);
  expect(lineD(square, 0, 3).endsWith('Z')).toBe(false);
  expect(lineD(square, 3).startsWith('M0 100C')).toBe(true);
  expect(dotsD([{ x: 1, y: 2 }])).toBe('M1 2h0');
});
