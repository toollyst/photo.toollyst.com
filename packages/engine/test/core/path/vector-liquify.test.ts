import { describe, expect, it } from 'vitest';

import {
  liquifyPathAlong,
  type VectorLiquifyTool,
} from '../../../src/core/path/vector-liquify';
import type { PathData, PathXY } from '../../../src/core/path/vector-path';

/** A square 100 across round (100, 100), corners only. */
const SQUARE: PathData = [
  {
    closed: true,
    points: [
      { x: 50, y: 50 },
      { x: 150, y: 50 },
      { x: 150, y: 150 },
      { x: 50, y: 150 },
    ],
  },
];

const points = (path: PathData) => path.flatMap((subpath) => subpath.points);
const MIDDLE = { x: 100, y: 100 };
const from = (p: PathXY, q: PathXY = MIDDLE) =>
  Math.hypot(p.x - q.x, p.y - q.y);

const run = (tool: VectorLiquifyTool, drag: PathXY[], radius = 40, more = {}) =>
  liquifyPathAlong(SQUARE, drag, { tool, radius, intensity: 100, ...more });

describe('liquifyPathAlong', () => {
  it('is null when the brush reaches nothing', () => {
    expect(
      run('warp', [
        { x: 300, y: 300 },
        { x: 320, y: 300 },
      ]),
    ).toBeNull();
  });

  it('warps the top edge along with the drag, leaving the rest', () => {
    const made = run('warp', [
      { x: 100, y: 50 },
      { x: 100, y: 20 },
    ]);
    if (!made) throw new Error('nothing');
    const top = Math.min(...points(made).map((p) => p.y));
    // Pulled up toward where the drag went.
    expect(top).toBeLessThan(35);
    // The bottom corners are where they were.
    expect(points(made)).toContainEqual({ x: 150, y: 150 });
    expect(points(made)).toContainEqual({ x: 50, y: 150 });
    expect(made[0].closed).toBe(true);
  });

  it('puckers in and bloats out round a click inside by the edge', () => {
    const at = [{ x: 140, y: 100 }];
    const pucker = run('pucker', at);
    const bloat = run('bloat', at);
    if (!pucker || !bloat) throw new Error('nothing');
    const right = (path: PathData) => {
      const near = points(path).filter((p) => Math.abs(p.y - 100) < 15);
      return near.map((p) => p.x);
    };
    // The right edge (x = 150) drawn in toward the click, or pushed out.
    expect(Math.min(...right(pucker))).toBeLessThan(147);
    expect(Math.max(...right(bloat))).toBeGreaterThan(153);
    // Bloat stops at the brush's edge.
    expect(Math.max(...right(bloat))).toBeLessThanOrEqual(180.01);
  });

  it('twirls the edge round the brush, turning it', () => {
    const made = run('twirl', [{ x: 150, y: 100 }], 40, { rate: 90 });
    if (!made) throw new Error('nothing');
    // The edge was x = 150; turned, its points leave that line.
    const moved = points(made).filter(
      (p) => from(p, { x: 150, y: 100 }) < 30 && Math.abs(p.x - 150) > 3,
    );
    expect(moved.length).toBeGreaterThan(0);
  });

  it('scallops in and crystallizes out round a brush inside by the edge', () => {
    const drag = [{ x: 100, y: 60 }];
    const scallop = run('scallop', drag, 40, { complexity: 3 });
    const crystal = run('crystallize', drag, 40, { complexity: 3 });
    if (!scallop || !crystal) throw new Error('nothing');
    const top = (path: PathData) =>
      points(path)
        .filter((p) => p.y < 100)
        .map((p) => p.y);
    // The top edge (y = 50) scalloped in, never out; spiked out.
    expect(Math.min(...top(scallop))).toBeGreaterThanOrEqual(49.99);
    expect(Math.max(...top(scallop))).toBeGreaterThan(55);
    expect(Math.min(...top(crystal))).toBeLessThan(45);
  });

  it('wrinkles the same way for the same seed', () => {
    const drag = [{ x: 100, y: 50 }];
    const one = run('wrinkle', drag, 40, { seed: 3 });
    const two = run('wrinkle', drag, 40, { seed: 3 });
    expect(one).toEqual(two);
    if (!one) throw new Error('nothing');
    expect(points(one).some((p) => Math.abs(p.y - 50) > 2 && p.y < 140)).toBe(
      true,
    );
  });

  it('keeps the curves the brush does not reach', () => {
    const curved: PathData = [
      {
        closed: false,
        points: [
          { x: 0, y: 0, out: { x: 30, y: -30 } },
          { x: 100, y: 0, in: { x: 70, y: -30 }, out: { x: 130, y: 30 } },
          { x: 200, y: 0, in: { x: 170, y: 30 } },
        ],
      },
    ];
    const made = liquifyPathAlong(curved, [{ x: 190, y: 0 }], {
      tool: 'bloat',
      radius: 20,
    });
    if (!made) throw new Error('nothing');
    expect(made[0].points[0]).toEqual(curved[0].points[0]);
    expect(made[0].points[1].in).toEqual({ x: 70, y: -30 });
    expect(made[0].points[1].out).toBeUndefined();
  });
});
