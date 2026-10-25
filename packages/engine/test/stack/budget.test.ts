import { describe, expect, it } from 'vitest';

import { tileBoxes } from '../../src/core/picture-tiles';
import { memoryBudgetOf } from '../../src/render/memory-budget';
import {
  panoramaBytes,
  panoramaWork,
  stackBytes,
  stackWork,
} from '../../src/stack/budget';
import type { PanoramaPlan } from '../../src/stack/panorama';

/*
 * Panorama and Merge photos are made at their own size, never shrunk to
 * a canvas or a texture (high-bit-pipeline.md §3): the plan keeps the
 * size, the GPU gets it in tiles that each fit, and only the memory budget
 * (70 % of RAM) can say no, in words.
 */

const GB = 1024 ** 3;

/** `count` shots of `width` × `height`, each `step` px further along. */
function sweep(
  count: number,
  width: number,
  height: number,
  step: number,
): PanoramaPlan {
  return {
    layout: 'perspective',
    focal: null,
    dropped: [],
    sizes: Array.from({ length: count }, () => ({ width, height })),
    placed: Array.from({ length: count }, (_, index) => ({
      index,
      h: [1, 0, index * step, 0, 1, 0, 0, 0, 1],
    })),
  };
}

describe('a panorama’s size', () => {
  // Six 24 MP shots across: 30,000 px wide.
  const plan = sweep(6, 6000, 4000, 4800);

  it('is its own, 30,000 px wide, past any canvas', () => {
    const work = panoramaWork(plan, memoryBudgetOf(64 * GB));
    expect(work.width).toBe(30000);
    expect(work.height).toBe(4000);
  });

  it('comes in tiles that each fit the GPU and cover it exactly', () => {
    const { width, height } = panoramaWork(plan, null);
    for (const side of [16384, 8192, 4096]) {
      const tiles = tileBoxes(width, height, side);
      expect(tiles.length).toBe(
        Math.ceil(width / side) * Math.ceil(height / side),
      );
      let area = 0;
      for (const tile of tiles) {
        expect(tile.width).toBeLessThanOrEqual(side);
        expect(tile.height).toBeLessThanOrEqual(side);
        expect(tile.x + tile.width).toBeLessThanOrEqual(width);
        expect(tile.y + tile.height).toBeLessThanOrEqual(height);
        area += tile.width * tile.height;
      }
      expect(area).toBe(width * height);
    }
  });

  it('holds about 16 bytes a pixel of every shot and of the panorama', () => {
    // 6 × 24 MP shots, the largest once more, and the panorama twice.
    expect(panoramaBytes(plan.sizes, { width: 30000, height: 4000 })).toBe(
      16 * 24e6 * 7 + 32 * 120e6,
    );
    // Warping the edge and filling them hold more.
    const warped = panoramaBytes(
      plan.sizes,
      { width: 30000, height: 4000 },
      { warp: true, fill: true },
    );
    expect(warped).toBeGreaterThan(16 * 24e6 * 7 + 32 * 120e6);
  });

  it('is said in words, never shrunk, past the memory budget', () => {
    // An 8 GB Mac keeps 5.6 GB: not enough for the filled 30,000 px sweep.
    expect(() =>
      panoramaWork(plan, memoryBudgetOf(8 * GB), { warp: true, fill: true }),
    ).toThrow(
      /This panorama at 30000 × 4000 px needs about .* GB of memory to make, more than the 6\.0 GB the engine may use/,
    );
    expect(() =>
      panoramaWork(plan, memoryBudgetOf(64 * GB), { warp: true, fill: true }),
    ).not.toThrow();
  });
});

describe('merging photos', () => {
  it('fits a stack of 24 MP shots in a 16 GB machine’s budget', () => {
    const size = { width: 6000, height: 4000 };
    expect(stackWork(size, 5, 'hdr', memoryBudgetOf(16 * GB))).toBe(
      stackBytes(size, 5, 'hdr'),
    );
    // The per-pixel modes hold less than the pyramids.
    expect(stackBytes(size, 5, 'median')).toBeLessThan(
      stackBytes(size, 5, 'hdr'),
    );
  });

  it('says so past the budget', () => {
    expect(() =>
      stackWork({ width: 16384, height: 16384 }, 9, 'focus', 4 * GB),
    ).toThrow(/Merging these photos at 16384 × 16384 px needs about/);
  });
});
