import { describe, expect, it } from 'vitest';

import {
  memoryDisk,
  OutOfDisk,
  type Plane,
  SpillPool,
} from '../../src/core/pixels/spill-plane';
import { boundaryWarp, cropToFilled } from '../../src/stack/boundary-warp';
import { fillEdges } from '../../src/stack/fill-edges';
import {
  gridRows,
  type PanoramaLayout,
  planPanorama,
  stitch,
  stitchLayout,
  stitchRows,
  stitchSeams,
} from '../../src/stack/panorama';
import {
  boundaryWarpSpilled,
  cropToFilledSpilled,
  fillEdgesSpilled,
  onShots,
  stitchSpilled,
  stretchSpilled,
} from '../../src/stack/spilled';

/*
 * Panoramas past the memory they may hold (RT-154; Merge photos:
 * `merge-gpu.test.ts`): with
 * a pool a hundredth of what the work needs, every band but a few goes to
 * the disk and comes back, and the pixels are the in-memory ones bit for
 * bit (filling edges fills tile by tile: its fill is its own, the
 * picture kept). What the pool held stays within its limit.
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
  const cases: [PanoramaLayout, { blend?: boolean; crop?: boolean }][] = [
    ['perspective', {}],
    ['perspective', { blend: false }],
    ['reposition', { crop: true }],
    ['cylindrical', {}],
  ];

  for (const [layout, options] of cases) {
    it(`stitches the same pixels (${layout}, ${JSON.stringify(options)}), spilling`, async () => {
      const plan = planPanorama(shots, layout);
      expect(plan.placed.length).toBe(2);
      const photos = shots.map(levelsOf);
      const inMemory = stitch(photos, plan, options);
      const { pool, disk } = smallPool();
      const planes = [];
      for (const photo of photos) planes.push(await planeOf(pool, photo, 4));
      const out = await stitchSpilled(planes, plan, options, pool);
      expect(pool.peak).toBeLessThanOrEqual(LIMIT);
      expect(pool.written).toBeGreaterThan(inMemory.data.byteLength);
      expect(disk.files.size).toBeGreaterThan(0);
      expect([out.width, out.height]).toEqual([
        inMemory.width,
        inMemory.height,
      ]);
      expect(bitsApart(await all(out), inMemory.data)).toBe(0);
      pool.close();
      expect(disk.files.size).toBe(0);
    });
  }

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

  it('fills its edges tile by tile: the picture kept, every pixel opaque', async () => {
    const plan = planPanorama(shots, 'perspective');
    const stitched = stitch(shots.map(levelsOf), plan);
    // A fill needs room round each tile: a pool of 1 MiB, still a part of the 1.5 MB panorama.
    const limit = 1024 * 1024;
    const pool = new SpillPool(limit, memoryDisk());
    const plane = await planeOf(pool, stitched, 4);
    expect(stitched.data.byteLength).toBeGreaterThan(limit);
    const filled = await fillEdgesSpilled(plane, pool);
    expect(pool.peak).toBeLessThanOrEqual(limit);
    expect(pool.written).toBeGreaterThan(0);
    const data = await all(filled);
    let holes = 0;
    let most = 0;
    for (let p = 0; p < data.length / 4; p++) {
      expect(data[p * 4 + 3]).toBe(255);
      if (stitched.data[p * 4 + 3] < 128) {
        holes++;
        most = Math.max(most, data[p * 4 + 1]);
        continue;
      }
      for (let c = 0; c < 3; c++) {
        expect(data[p * 4 + c]).toBe(stitched.data[p * 4 + c]);
      }
    }
    expect(holes).toBeGreaterThan(1000);
    // Filled from the picture, not left black.
    expect(most).toBeGreaterThan(100);
    // In memory too every pixel ends opaque.
    expect(
      fillEdges(stitched).data.every((v, i) => i % 4 !== 3 || v === 255),
    ).toBe(true);
  });

  it('reads a part again, wider, when the work asked for more than it was given', async () => {
    const plan = planPanorama(shots, 'cylindrical');
    const photos = shots.map(levelsOf);
    const inMemory = stitch(photos, plan);
    const { pool } = smallPool();
    const planes: Plane[] = [];
    for (const photo of photos) planes.push(await planeOf(pool, photo, 4));
    const placed = plan.placed.map(({ index }) => planes[index]);
    const layout = stitchLayout(plan);
    const reach = placed.map(() => new Float32Array(layout.gw * layout.gh));
    const colors = placed.map(
      () => new Float32Array(layout.gw * layout.gh * 3),
    );
    let runs = 0;
    // Nothing read at first: every pixel asked for is past what was given.
    await onShots(
      pool,
      placed,
      placed.map(() => null),
      (parts) => {
        runs++;
        gridRows(layout, parts, reach, colors, 0, layout.gh);
      },
    );
    expect(runs).toBe(2);
    const seams = stitchSeams(layout, plan, reach, colors);
    const { width, height } = seams.box;
    const out = new Float32Array(width * height * 4);
    await onShots(
      pool,
      placed,
      placed.map(() => ({ x: 0, y: 0, width: 1, height: 1 })),
      (parts) => {
        out.fill(0);
        stitchRows(layout, parts, seams, { x: 0, y: 0, width, height }, out);
      },
    );
    expect(bitsApart(out, inMemory.data)).toBe(0);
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
        const planes = [];
        for (const photo of shots.map(levelsOf)) {
          planes.push(await planeOf(pool, photo, 4));
        }
        await stitchSpilled(planes, plan, {}, pool);
      })(),
    ).rejects.toBeInstanceOf(OutOfDisk);
  });
});
