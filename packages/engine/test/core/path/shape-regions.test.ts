import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import type { Outline, Paper } from '../../../src/core/path/path-ops';
import {
  atOnce,
  buildShapes,
  type RegionWork,
  regionsOnLines,
  shapeRegions,
} from '../../../src/core/path/shape-regions';
import type { PathData, PathXY } from '../../../src/core/path/vector-path';
import { filledArea } from '../measure-outline';

const lib = paper as unknown as Paper;
const area = (path: PathData) => Math.round(filledArea(path, 'nonzero'));

const square = (x: number, y: number, side: number): Outline => ({
  path: [
    {
      closed: true,
      points: [
        { x, y },
        { x: x + side, y },
        { x: x + side, y: y + side },
        { x, y: y + side },
      ],
    },
  ],
  fillRule: 'nonzero',
});

/** Two that overlap, one that touches the second alone, one far off. */
const SHAPES = [
  square(0, 0, 100),
  square(50, 50, 100),
  square(140, 50, 100),
  square(500, 0, 50),
];

describe('the regions shapes make', () => {
  it('are each what the same shapes cover, whatever does not touch whole', () => {
    const regions = atOnce(shapeRegions(lib, SHAPES));
    const said = regions
      .map(({ of, path }) => `${of.join('+')}: ${area(path)}`)
      .sort();
    expect(said).toEqual([
      '0+1: 2500',
      '0: 7500',
      '1+2: 1000',
      '1: 6500',
      '2: 9000',
      '3: 2500',
    ]);
  });

  it('are apart where one shape is cut in two by another', () => {
    const regions = atOnce(
      shapeRegions(lib, [square(0, 0, 90), square(30, -10, 30)]),
    );
    // Not cut through: one piece round it.
    expect(regions.filter(({ of }) => String(of) === '0')).toHaveLength(1);
    const bar: Outline = {
      path: [
        {
          closed: true,
          points: [
            { x: 30, y: -10 },
            { x: 60, y: -10 },
            { x: 60, y: 100 },
            { x: 30, y: 100 },
          ],
        },
      ],
      fillRule: 'nonzero',
    };
    const cut = atOnce(shapeRegions(lib, [square(0, 0, 90), bar]));
    expect(cut.filter(({ of }) => String(of) === '0')).toHaveLength(2);
  });

  it('rests after every shape', () => {
    const steps = shapeRegions(lib, SHAPES);
    let rests = 0;
    while (!steps.next().done) rests++;
    expect(rests).toBe(SHAPES.length);
  });
});

describe('building with them', () => {
  const regions = atOnce(shapeRegions(lib, SHAPES));
  const on = (...line: PathXY[]) => regionsOnLines(lib, regions, [line])[0];
  const built = (work: RegionWork) => {
    const { changed, made } = atOnce(buildShapes(lib, SHAPES, regions, work));
    return {
      changed: changed.map(({ from, path }) => [from, path && area(path)]),
      made: made.map(({ from, path }) => [from, area(path)]),
    };
  };
  const [A, AB, B, C, FAR] = [
    { x: 25, y: 25 },
    { x: 75, y: 75 },
    { x: 125, y: 125 },
    { x: 200, y: 100 },
    { x: 525, y: 25 },
  ];

  it('joins what a line goes through, painted as where it began, and leaves the rest', () => {
    // From the first alone into where both are.
    expect(built({ join: [on(A, AB)] })).toEqual({
      changed: [
        [0, null],
        [1, 7500],
      ],
      made: [[0, 10000]],
    });
    // The other way round, it is the second's: that is what shows there.
    expect(built({ join: [on(AB, A)] }).made).toEqual([[1, 10000]]);
    // Right through: between its points too.
    expect(built({ join: [on(A, C)] }).made[0][1]).toBeCloseTo(26_500, -1);
  });

  it('takes a region out of every shape it is in', () => {
    expect(built({ take: on(AB) })).toEqual({
      changed: [
        [0, 7500],
        [1, 7500],
      ],
      made: [],
    });
    expect(built({ take: on(FAR) })).toEqual({
      changed: [[3, null]],
      made: [],
    });
  });

  it('is one thing where a region is in more than one', () => {
    // Taken is not joined.
    expect(built({ join: [on(A, B)], take: on(AB) }).made).toEqual([
      [0, 14_000],
    ]);
    expect(built({ join: [on(A, AB), on(AB, B)] }).made).toEqual([
      [0, 10_000],
      [1, 6500],
    ]);
  });

  it('is nothing where there is no shape', () => {
    expect(on({ x: 400, y: 400 })).toEqual([]);
    expect(built({ join: [[]] })).toEqual({ changed: [], made: [] });
  });
});
