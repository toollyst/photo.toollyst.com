import { describe, expect, it } from 'vitest';

import {
  memoryDisk,
  OutOfDisk,
  type Plane,
  SpillPool,
} from '../../src/core/pixels/spill-plane';
import { cellsOf, markFilled } from '../../src/retouch/fill-match';
import { boundaryWarp, cropToFilled } from '../../src/stack/boundary-warp';
import { fillCores } from '../../src/stack/fill-edges';
import { planPanorama, stitch } from '../../src/stack/panorama';
import {
  boundaryWarpSpilled,
  clearOf,
  cropToFilledSpilled,
  stretchSpilled,
} from '../../src/stack/spilled';

/*
 * Panoramas past the memory they may hold (RT-154; the stitch itself runs
 * on the GPU: `gpu-parity.spec.ts`; Merge photos: `merge-gpu.test.ts`): with
 * a pool a hundredth of what the work needs, every band but a few goes to
 * the disk and comes back, and the pixels are the in-memory ones bit for
 * bit. What the pool held stays within its limit. (The edge of one a
 * texture holds is warped, cropped and filled on the GPU, held to the
 * same in `gpu-parity.spec.ts`.)
 */

/** A pool far smaller than the work: 64 KiB in memory, a disk in memory past it. */
const LIMIT = 64 * 1024;
const smallPool = (room?: number) => {
  const disk = memoryDisk(room);
  return { pool: new SpillPool(LIMIT, disk), disk };
};

/** The float bits apart: none when the pixels are the same. */
function bitsApart(a: ArrayLike<number>, b: ArrayLike<number>) {
  expect(a.length).toBe(b.length);
  const x = new Uint32Array(Float32Array.from(a).buffer);
  const y = new Uint32Array(Float32Array.from(b).buffer);
  let apart = 0;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) apart++;
  return apart;
}

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

/** A scene of overlapping gray boxes: corners everywhere, the same every run. */
function scene(width: number, height: number): Float32Array {
  const out = new Float32Array(width * height).fill(0.5);
  const next = random(7);
  for (let k = 0; k < (width * height) / 150; k++) {
    const w = 4 + next() * 22;
    const h = 4 + next() * 22;
    const x0 = Math.floor(next() * width);
    const y0 = Math.floor(next() * height);
    const v = next();
    for (let y = y0; y < Math.min(height, y0 + h); y++) {
      for (let x = x0; x < Math.min(width, x0 + w); x++) out[y * width + x] = v;
    }
  }
  return out;
}

type Gray = { data: Float32Array; width: number; height: number };

/** `w` × `h` of the scene from `from` (and `down`), its light times `gain`. */
const cut = (
  all: Float32Array,
  width: number,
  from: number,
  w: number,
  h: number,
  { gain = 1, down = 0 } = {},
): Gray => {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      data[y * w + x] = all[(y + down) * width + from + x] * gain;
    }
  }
  return { data, width: w, height: h };
};

/** A gray shot as the GPU engine's levels (0–255 floats), its red past white. */
const levelsOf = ({ data, width, height }: Gray) => {
  const out = new Float32Array(width * height * 4);
  data.forEach((v, p) => {
    out.set([v * 330, v * 255, v * 190 + 4, 255], p * 4);
  });
  return { data: out, width, height };
};

async function planeOf(
  pool: SpillPool,
  {
    data,
    width,
    height,
  }: { data: Float32Array; width: number; height: number },
  channels: number,
) {
  const plane = pool.plane(width, height, channels);
  await plane.write(data);
  return plane;
}

/** All of a plane, after the work: read whole, past the pool's limit. */
async function all(plane: Plane) {
  return Float32Array.from(await plane.read());
}

describe('a panorama past memory', () => {
  const scenery = scene(420, 230);
  const shots = [
    cut(scenery, 420, 0, 260, 210),
    cut(scenery, 420, 150, 260, 210, { gain: 0.85, down: 14 }),
  ];

  it('warps the edge and crops it as in memory, spilling', async () => {
    const plan = planPanorama(shots, 'perspective');
    const stitched = stitch(shots.map(levelsOf), plan);
    for (const amount of [0.6, 1]) {
      const warped = boundaryWarp(stitched, amount);
      const cropped = cropToFilled(warped);
      const { pool } = smallPool();
      const plane = await planeOf(pool, stitched, 4);
      const spilledWarp = await boundaryWarpSpilled(plane, amount, pool);
      const spilledCrop = await cropToFilledSpilled(spilledWarp, pool);
      expect(pool.peak).toBeLessThanOrEqual(LIMIT);
      expect(bitsApart(await all(spilledWarp), warped.data)).toBe(0);
      expect([spilledCrop.width, spilledCrop.height]).toEqual([
        cropped.width,
        cropped.height,
      ]);
      expect(bitsApart(await all(spilledCrop), cropped.data)).toBe(0);
      pool.close();
    }
    // Nothing to warp or crop: the plane itself.
    const { pool } = smallPool();
    const plane = await planeOf(pool, stitched, 4);
    expect(await boundaryWarpSpilled(plane, 0, pool)).toBe(plane);
    const full = await planeOf(
      pool,
      {
        ...stitched,
        data: stitched.data.map((v, i) => (i % 4 === 3 ? 255 : v)),
      },
      4,
    );
    expect(await cropToFilledSpilled(full, pool)).toBe(full);
  });

  it('counts the clear of each part to fill as reading it through does, spilling', async () => {
    const plan = planPanorama(shots, 'perspective');
    const { data, width, height } = stitch(shots.map(levelsOf), plan);
    const { pool } = smallPool();
    const plane = await planeOf(
      pool,
      { data: data.map((v) => v / 255), width, height },
      4,
    );
    const cores = fillCores(plane, { whole: 22500, round: 30 });
    expect(cores.length).toBeGreaterThan(4);
    const { clear, holes } = await clearOf(plane, cores, pool);
    expect(pool.peak).toBeLessThanOrEqual(LIMIT);
    let total = 0;
    const { cellsW, cellsH } = cellsOf(width, height);
    const marked = new Uint32Array(cellsW * cellsH * 2);
    for (const [i, core] of cores.entries()) {
      let count = 0;
      for (let y = core.y; y < core.y + core.height; y++) {
        for (let x = core.x; x < core.x + core.width; x++) {
          if (data[(y * width + x) * 4 + 3] >= 128) continue;
          count++;
          markFilled(marked, cellsW, x, y);
        }
      }
      expect(clear[i]).toBe(count);
      total += count;
    }
    expect(total).toBeGreaterThan(1000);
    // And which they are, a bit each.
    expect(holes).toEqual(marked);
  });

  it('reads a part again, wider, when the work asked for more than it was given', async () => {
    const plan = planPanorama(shots, 'cylindrical');
    const inMemory = stitch(shots.map(levelsOf), plan);
    const { pool } = smallPool();
    // A column given only its own rows reads the rows it stretches from again.
    const stretched = boundaryWarp(inMemory, 1);
    const plane = await planeOf(pool, inMemory, 4);
    const tall = await stretchSpilled(plane, false, 1, pool, { guess: false });
    const wide = await stretchSpilled(tall, true, 1, pool);
    expect(bitsApart(await all(wide), stretched.data)).toBe(0);
  });

  it('says the disk is full when the bands find no room there', async () => {
    const plan = planPanorama(shots, 'perspective');
    const { pool } = smallPool(LIMIT);
    await expect(
      (async () => {
        const stitched = stitch(shots.map(levelsOf), plan);
        await boundaryWarpSpilled(await planeOf(pool, stitched, 4), 1, pool);
      })(),
    ).rejects.toBeInstanceOf(OutOfDisk);
  });
});
