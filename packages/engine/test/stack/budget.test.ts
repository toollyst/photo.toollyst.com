import { describe, expect, it } from 'vitest';

import { tileBoxes } from '../../src/core/pixels/picture-tiles';
import { memoryBudgetOf } from '../../src/render/memory-budget';
import { ROW_FLOATS } from '../../src/stack/band-rows';
import {
  panoramaBytes,
  panoramaParts,
  panoramaWork,
  SPILL_SHARE,
  stackBytes,
  stackWork,
} from '../../src/stack/budget';
import { FILL_BYTES_A_PIXEL } from '../../src/stack/fill-edges';
import type { PanoramaPlan } from '../../src/stack/panorama';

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
    // Warped on the CPU (it is past one texture), two pictures more.
    expect(
      panoramaBytes(
        plan.sizes,
        { width: 30000, height: 4000 },
        { warp: true, cpu: true },
      ),
    ).toBe(16 * 24e6 * 7 + 64 * 120e6);
  });

  it('holds the most of what it does in turn, not all of it at once', () => {
    // Two 24 MP shots: the shots are let go before its edge is warped
    // (two pictures and where each line reads from) and filled.
    const shots = [
      { width: 6000, height: 4000 },
      { width: 6000, height: 4000 },
    ];
    const out = { width: 9600, height: 4000 };
    const parts = panoramaParts(shots, out, { warp: true, fill: true });
    expect(parts.stitch).toBe(panoramaBytes(shots, out));
    expect(parts.warp).toBeGreaterThan(32 * 38.4e6);
    expect(parts.warp).toBeLessThan(32 * 38.4e6 * 1.05);
    expect(parts.fill).toBe(FILL_BYTES_A_PIXEL * 38.4e6);
    expect(panoramaBytes(shots, out, { warp: true, fill: true })).toBe(
      parts.fill,
    );
    // Past 48 MP, the picture and one piece of the fill; past the budget
    // the picture is on the disk, and the piece alone is held.
    const large = { width: 11100, height: 5740 };
    const piece = FILL_BYTES_A_PIXEL * 8362 * 5740;
    expect(panoramaParts(shots, large, { fill: true }).fill).toBe(
      16 * large.width * large.height + piece,
    );
    expect(
      panoramaParts(shots, large, { fill: true, spilled: true }).fill,
    ).toBe(piece);
    // Until, past about 200 MP, the picture it all comes back to holds
    // more, brought to what is round what was filled (3 bytes a pixel, or
    // 48 MP laid on at a time).
    const most = { width: 16384, height: 16384 };
    const picture = 16 * 16384 ** 2;
    const last = panoramaParts(shots, most, { fill: true, spilled: true }).fill;
    expect(last).toBeGreaterThan(picture + 16 * 47e6);
    expect(last).toBeLessThan(picture * 1.25);
    // What isn't asked for holds nothing.
    expect(panoramaParts(shots, out)).toEqual({
      stitch: parts.stitch,
      warp: 0,
      fill: 0,
    });
  });

  it('warped and filled stays within an 8 GB Mac’s budget: two shots of 24 MP, two and three of 45', () => {
    const budget = memoryBudgetOf(8 * GB);
    for (const [count, width, height, step, spills] of [
      [2, 6000, 4000, 3600, false],
      [2, 8192, 5464, 3522, false],
      [3, 8192, 5464, 4048, true],
    ] as const) {
      const said = `${count} × ${width}`;
      const work = panoramaWork(
        sweep(count, width, height, step),
        budget,
        { warp: true, fill: true },
        6 * GB,
      );
      expect(work.parts.fill, said).toBeLessThan(budget);
      expect(work.parts.warp, said).toBeLessThan(budget);
      // Three are filled a piece at a time with the panorama on the disk.
      expect(work.spill !== null, said).toBe(spills);
      expect(work.bytes > budget, said).toBe(spills);
    }
  });

  it('past the memory budget goes to the disk, half the budget kept in memory', () => {
    // An 8 GB Mac keeps 6.0 GB: the 6.5 GB sweep spills, and so does it
    // warped on the CPU (10 GB), when the disk has room.
    const budget = memoryBudgetOf(8 * GB);
    const plain = panoramaWork(plan, budget, {}, 500e9);
    expect(plain.bytes).toBeGreaterThan(budget);
    expect(plain.spill).toEqual({
      limit: Math.floor(budget * SPILL_SHARE),
      disk: plain.bytes - Math.floor(budget * SPILL_SHARE),
    });
    const all = panoramaWork(plan, budget, { warp: true, cpu: true }, 500e9);
    expect(all.spill?.limit).toBe(plain.spill?.limit);
    expect(all.spill?.disk).toBeGreaterThan(7e9);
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
});

describe('merging photos', () => {
  const shotsOf = (size: { width: number; height: number }, count: number) =>
    Array.from({ length: count }, () => size);

  it('fits a stack of 24 MP shots in a 16 GB machine’s budget', () => {
    const size = { width: 6000, height: 4000 };
    const shots = shotsOf(size, 5);
    expect(stackWork(size, shots, 'hdr', memoryBudgetOf(16 * GB))).toEqual({
      bytes: stackBytes(size, shots, 'hdr'),
      spill: null,
      kept: false,
    });
    // Focus stacking keeps its groups' sharpness while that fits too, and
    // works it out again when it does not.
    const sixteen = shotsOf(size, 16);
    expect(stackWork(size, sixteen, 'focus', 32 * GB)).toEqual({
      bytes: stackBytes(size, sixteen, 'focus', { kept: true }),
      spill: null,
      kept: true,
    });
    const tight = stackBytes(size, sixteen, 'focus') + 1;
    expect(stackWork(size, sixteen, 'focus', tight)).toEqual({
      bytes: stackBytes(size, sixteen, 'focus'),
      spill: null,
      kept: false,
    });
    // The per-pixel modes hold less than the pyramids.
    expect(stackBytes(size, shots, 'median')).toBeLessThan(
      stackBytes(size, shots, 'hdr'),
    );
  });

  it('holds the shots and a shot’s work, not every shot sized at once', () => {
    const size = { width: 6000, height: 4000 };
    const other = { width: 3300, height: 3200 };
    // The shots, the result and each shot's warp table.
    const heldOf = (count: number) =>
      16 * (size.width * size.height * 2 + count * other.width * other.height) +
      2 * (count + 1) * size.height * ROW_FLOATS * 4;
    for (const mode of [
      'hdr',
      'focus',
      'median',
      'mean',
      'lighten',
      'darken',
    ]) {
      // Past the shots and the result, what it works with does not grow
      // with the shots (the median's pile is made a band at a time).
      const past = (count: number) =>
        stackBytes(size, [size, ...shotsOf(other, count)], mode) -
        heldOf(count);
      expect(past(15), mode).toBeGreaterThan(0);
      expect(past(500), mode).toBeLessThanOrEqual(
        mode === 'median' ? past(15) * 1.1 : past(15),
      );
    }
    // Sixteen shots fit a 16 GB machine.
    expect(
      stackWork(
        size,
        [size, ...shotsOf(other, 15)],
        'hdr',
        memoryBudgetOf(16 * GB),
      ).spill,
    ).toBeNull();
    // A thousand do not, and go to the disk.
    expect(
      stackWork(
        size,
        [size, ...shotsOf(other, 999)],
        'median',
        memoryBudgetOf(16 * GB),
        500e9,
      ).spill,
    ).not.toBeNull();
  });

  it('past the budget reads shots of its size where they are kept, never to the disk again', () => {
    // 80 shots of 24 MP on a 32 GB machine: 31 GB of shots, which the
    // engine keeps on the scratch past its budget; what goes there for
    // the merge is its own work.
    const size = { width: 6000, height: 4000 };
    const shots = shotsOf(size, 80);
    const budget = memoryBudgetOf(32 * GB);
    const work = stackWork(size, shots, 'median', budget, 500e9);
    const shotBytes = 16 * size.width * size.height * 79;
    expect(work.spill).toEqual({
      limit: Math.floor(budget * SPILL_SHARE),
      disk: Math.max(
        0,
        work.bytes - shotBytes - Math.floor(budget * SPILL_SHARE),
      ),
    });
    // So a disk with room for the work, not again for the shots, is enough.
    expect(() => stackWork(size, shots, 'median', budget, 2e9)).not.toThrow();
  });

  it('past the budget goes to the disk, and says so only without room there', () => {
    const size = { width: 16384, height: 16384 };
    const shots = shotsOf(size, 9);
    const work = stackWork(size, shots, 'focus', 4 * GB, 500e9);
    expect(work.spill?.limit).toBe(2 * GB);
    expect(() => stackWork(size, shots, 'focus', 4 * GB, 2e9)).toThrow(
      /^Merging these photos at 16384 × 16384 px needs about \d+ GB on disk, and 2\.0 GB is free/,
    );
  });
});
