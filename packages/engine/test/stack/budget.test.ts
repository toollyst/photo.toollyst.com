import { describe, expect, it } from 'vitest';

import { tileBoxes } from '../../src/core/picture-tiles';
import { memoryDisk, SpillPool } from '../../src/core/spill-plane';
import { memoryBudgetOf } from '../../src/render/memory-budget';
import {
  panoramaBytes,
  panoramaWork,
  SPILL_SHARE,
  stackBytes,
  stackWork,
} from '../../src/stack/budget';
import { exposureFusion } from '../../src/stack/merge';
import type { PanoramaPlan } from '../../src/stack/panorama';
import { stitch } from '../../src/stack/panorama';
import { mergeSpilled, stitchSpilled } from '../../src/stack/spilled';

/*
 * Panorama and Merge photos are made at their own size, never shrunk to
 * a canvas or a texture (high-bit-pipeline.md §3): the plan keeps the
 * size, the GPU gets it in tiles that each fit, and the memory budget
 * (70 % of RAM) bounds the memory, not what can be made (RT-154): past
 * it the work goes a band at a time with the rest on the disk's scratch,
 * and only a disk without room for that says no, in words.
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
    // Within a 64 GB machine's budget: made in memory.
    expect(work.spill).toBeNull();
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

  it('past the memory budget goes to the disk, half the budget kept in memory', () => {
    // An 8 GB Mac keeps 6.0 GB: the 6.5 GB sweep spills, and so does it
    // warped and filled (22 GB), when the disk has room.
    const budget = memoryBudgetOf(8 * GB);
    const plain = panoramaWork(plan, budget, {}, 500e9);
    expect(plain.bytes).toBeGreaterThan(budget);
    expect(plain.spill).toEqual({
      limit: Math.floor(budget * SPILL_SHARE),
      disk: plain.bytes - Math.floor(budget * SPILL_SHARE),
    });
    const all = panoramaWork(plan, budget, { warp: true, fill: true }, 500e9);
    expect(all.spill?.limit).toBe(plain.spill?.limit);
    expect(all.spill?.disk).toBeGreaterThan(15e9);
  });

  it('says so, in words, only when the disk has no room for the rest', () => {
    const budget = memoryBudgetOf(8 * GB);
    expect(() => panoramaWork(plan, budget, {}, 1e9)).toThrow(
      'This panorama at 30000 × 4000 px needs about 3.5 GB on disk, and 1.0 GB is free. Free up disk space, or use fewer or smaller photos.',
    );
    expect(() => panoramaWork(plan, budget, {}, null)).toThrow(
      'This panorama at 30000 × 4000 px needs about 6.5 GB of memory, more than the 6.0 GB the engine may use, and there is no scratch disk to hold the rest.',
    );
    // Within the budget the disk is never asked.
    expect(
      panoramaWork(plan, memoryBudgetOf(64 * GB), {}, null).spill,
    ).toBeNull();
  });

  it('with a budget far too small, comes out the same through the disk', async () => {
    const scenery = (x: number, y: number) =>
      (Math.sin(x * 0.07) * Math.cos(y * 0.05) + 1) * 140;
    const shot = (from: number) => {
      const data = new Float32Array(160 * 90 * 4);
      for (let y = 0; y < 90; y++) {
        for (let x = 0; x < 160; x++) {
          const v = scenery(from + x, y);
          data.set([v * 1.2, v, 255 - v, 255], (y * 160 + x) * 4);
        }
      }
      return { data, width: 160, height: 90 };
    };
    const small = sweep(3, 160, 90, 110);
    const shots = [0, 110, 220].map(shot);
    const budget = 128 * 1024;
    const work = panoramaWork(small, budget, {}, 1e9);
    expect(work.spill).not.toBeNull();
    const disk = memoryDisk();
    const pool = new SpillPool(work.spill?.limit ?? 0, disk);
    const planes = [];
    for (const { data, width, height } of shots) {
      const plane = pool.plane(width, height, 4);
      await plane.write(data);
      planes.push(plane);
    }
    const out = await stitchSpilled(planes, small, {}, pool);
    expect(pool.peak).toBeLessThanOrEqual(budget * SPILL_SHARE);
    expect(pool.peakOnDisk).toBeGreaterThan(0);
    const made = await out.read();
    const inMemory = stitch(shots, small);
    expect([out.width, out.height]).toEqual([inMemory.width, inMemory.height]);
    expect(
      new Uint32Array(Float32Array.from(made).buffer).every(
        (bits, i) => bits === new Uint32Array(inMemory.data.buffer)[i],
      ),
    ).toBe(true);
  });
});

describe('merging photos', () => {
  it('fits a stack of 24 MP shots in a 16 GB machine’s budget', () => {
    const size = { width: 6000, height: 4000 };
    expect(stackWork(size, 5, 'hdr', memoryBudgetOf(16 * GB))).toEqual({
      bytes: stackBytes(size, 5, 'hdr'),
      spill: null,
    });
    // The per-pixel modes hold less than the pyramids.
    expect(stackBytes(size, 5, 'median')).toBeLessThan(
      stackBytes(size, 5, 'hdr'),
    );
  });

  it('past the budget goes to the disk, and says so only without room there', () => {
    const size = { width: 16384, height: 16384 };
    const work = stackWork(size, 9, 'focus', 4 * GB, 500e9);
    expect(work.spill?.limit).toBe(2 * GB);
    expect(() => stackWork(size, 9, 'focus', 4 * GB, 2e9)).toThrow(
      /^Merging these photos at 16384 × 16384 px needs about \d+ GB on disk, and 2\.0 GB is free/,
    );
  });

  it('with a budget far too small, comes out the same through the disk', async () => {
    const width = 70;
    const height = 50;
    const images = [0, 1].map((k) => ({
      width,
      height,
      channels: 3,
      data: Float32Array.from(
        { length: width * height * 3 },
        (_, i) => (Math.sin(i * 0.01 * (k + 2)) + 1) * 0.6,
      ),
    }));
    const budget = 64 * 1024;
    const { spill } = stackWork({ width, height }, 2, 'hdr', budget, 1e9);
    expect(spill).not.toBeNull();
    const pool = new SpillPool(spill?.limit ?? 0, memoryDisk());
    const shots = [];
    for (const image of images) {
      const plane = pool.plane(width, height, 3);
      await plane.write(image.data);
      shots.push({ image: plane, covered: null });
    }
    const out = await mergeSpilled(shots, 'hdr', pool);
    expect(pool.peak).toBeLessThanOrEqual(budget * SPILL_SHARE);
    expect(pool.written).toBeGreaterThan(0);
    const covered = images.map(() => new Uint8Array(width * height).fill(1));
    const inMemory = exposureFusion(images, covered);
    const made = new Uint32Array(Float32Array.from(await out.read()).buffer);
    const want = new Uint32Array(inMemory.data.buffer);
    expect(made.every((bits, i) => bits === want[i])).toBe(true);
  });
});
