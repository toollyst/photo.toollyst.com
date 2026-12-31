import { describe, expect, it } from 'vitest';

import { tilingRepeat } from '../../../src/core/paint/pattern-tiling';

const tiling = (
  kind: Parameters<typeof tilingRepeat>[0]['kind'],
  more: Partial<Parameters<typeof tilingRepeat>[0]> = {},
) => ({ kind, offset: 0.5, gapX: 0, gapY: 0, ...more });

describe('pattern tiles', () => {
  it('repeats a grid cell, the artwork in the middle of its gap', () => {
    const grid = tilingRepeat(tiling('grid', { gapX: 0.5, gapY: 1 }), 20, 10);
    expect(grid.width).toBe(30);
    expect(grid.height).toBe(20);
    expect(grid.at).toEqual([{ x: 5, y: 5 }]);
  });

  it('moves every other row of bricks by the offset, and comes round', () => {
    const half = tilingRepeat(tiling('brick-row'), 20, 10);
    expect([half.width, half.height]).toEqual([20, 20]);
    // The second row's brick across the edge: both its halves.
    expect(half.at).toEqual(
      expect.arrayContaining([
        { x: 0, y: 0 },
        { x: -10, y: 10 },
        { x: 10, y: 10 },
      ]),
    );
    const third = tilingRepeat(
      tiling('brick-column', { offset: 1 / 3 }),
      20,
      10,
    );
    expect([third.width, third.height]).toEqual([60, 10]);
  });

  it('lays hexes three quarters apart, every other one half along', () => {
    const column = tilingRepeat(tiling('hex-column'), 20, 10);
    expect([column.width, column.height]).toEqual([30, 10]);
    expect(column.at).toEqual(expect.arrayContaining([{ x: 15, y: 5 }]));
    const row = tilingRepeat(tiling('hex-row'), 20, 10);
    expect([row.width, row.height]).toEqual([20, 15]);
  });

  it('gives a copy that reaches over an edge again from the other side', () => {
    // Overlapping: each cell smaller than its artwork.
    const { width, at } = tilingRepeat(tiling('grid', { gapX: -0.5 }), 20, 10);
    expect(width).toBe(10);
    expect(at.length).toBeGreaterThan(1);
    for (const each of at) {
      expect(each.x).toBeLessThan(width);
      expect(each.x + 20).toBeGreaterThan(0);
    }
  });
});
