import { afterEach, describe, expect, it } from 'vitest';

import { held, setMemoryBudget } from '../../src/render/cache';
import type { Picture } from '../../src/render/gpu/picture';
import { memoryBudgetOf, workingBytes } from '../../src/render/memory-budget';
import { holding, spilling } from '../../src/render/spill-work';
import { photos } from '../../src/render/state';
import { surfaceBytes, surfaceOf } from '../../src/render/surface';
import { panoramaParts, SPILL_SHARE } from '../../src/stack/budget';
import { openStand, standDevice } from './stand-ins';

/*
 * What a panorama's edge holds while it is warped or filled counts in the
 * engine's one memory budget (E-17): with the cache full of other photos,
 * the cache makes room before it starts, in memory and past it, and what
 * was counted is given back when it is done or fails.
 */

const { device } = standDevice();

const SHOT = { width: 6000, height: 4000 };
/** An 8 GB Mac's. */
const BUDGET = memoryBudgetOf(8 * 1024 ** 3);
const PARTS = panoramaParts(
  [SHOT, SHOT],
  { width: 9600, height: 4000 },
  { warp: true, fill: true },
);

/** The budget full of 24 MP photos, their pixels never made. */
function fill() {
  setMemoryBudget(BUDGET);
  const bytes = SHOT.width * SHOT.height * 16;
  for (let i = 0; i < Math.floor(BUDGET / bytes); i++) {
    const texture = { ...SHOT, destroy() {} } as unknown as GPUTexture;
    openStand(
      photos,
      `photo ${i}`,
      i,
      surfaceOf(device, { texture, ...SHOT } as Picture),
    );
  }
}

const cacheBytes = () =>
  [...photos.values()]
    .flatMap((photo) => [...held(photo)])
    .reduce((sum, surface) => sum + surfaceBytes(surface), 0);

afterEach(() => {
  photos.clear();
  setMemoryBudget(1024 * 1024 * 1024);
});

describe('a panorama’s edge in the memory budget', () => {
  it('has room made for it before it starts, in memory', async () => {
    for (const bytes of [PARTS.warp, PARTS.fill]) {
      fill();
      expect(cacheBytes() + bytes).toBeGreaterThan(BUDGET);
      const within = await holding(bytes, async () => {
        expect(workingBytes()).toBe(bytes);
        return cacheBytes() + workingBytes();
      });
      expect(within).toBeLessThanOrEqual(BUDGET);
      expect(cacheBytes()).toBeGreaterThan(0);
      expect(workingBytes()).toBe(0);
      photos.clear();
    }
  });

  it('past memory too, where a fill holds more than the pool keeps', async () => {
    fill();
    const limit = Math.floor(BUDGET * SPILL_SHARE);
    expect(PARTS.fill).toBeGreaterThan(limit);
    await spilling('This panorama', SHOT, { limit, disk: 0 }, async (pool) => {
      await pool.take(PARTS.fill);
      // The sweep has its turn while the picture is put up.
      await new Promise((done) => setTimeout(done, 0));
      expect(workingBytes()).toBe(PARTS.fill);
      expect(cacheBytes() + workingBytes()).toBeLessThanOrEqual(BUDGET);
      pool.done(PARTS.fill);
      expect(workingBytes()).toBe(0);
    });
  });

  it('gives back what it was counted for when it fails', async () => {
    const lost = new Error('The GPU was lost.');
    await expect(
      holding(PARTS.fill, async () => {
        throw lost;
      }),
    ).rejects.toBe(lost);
    expect(workingBytes()).toBe(0);
    await expect(
      spilling('This panorama', SHOT, { limit: 1, disk: 0 }, async (pool) => {
        await pool.take(PARTS.fill);
        throw lost;
      }),
    ).rejects.toBe(lost);
    expect(workingBytes()).toBe(0);
  });
});
