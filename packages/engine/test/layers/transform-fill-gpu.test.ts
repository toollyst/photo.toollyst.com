import { describe, expect, it, vi } from 'vitest';
import type { PixelBox } from '../../src/retouch/pixels';

/*
 * Straighten with Fill on the GPU (`layers/transform/gpu.ts`): the corners
 * a white sheet turned the same way doesn't reach (alpha under 250/255,
 * the test the passes make, read off the GPU) are filled by the GPU's
 * content-aware fill from the whole tilted picture, and made opaque; the
 * rest is the tilt as drawn. The tilt, the passes and the fill stand in
 * here as their WGSL works them.
 */

type Fake = { width: number; height: number; data: Float32Array };

const OUTSIDE = Math.fround(250 / 255);
const outside = (a: number) => Math.fround(a) < OUTSIDE;

const calls: {
  fill?: {
    area: Fake;
    box: PixelBox;
    hole: Uint8Array;
    avoid: unknown;
    sampled: PixelBox | null;
    seed: number;
  };
} = {};

/** The tilt: a picture's mean color everywhere, its alpha a ramp across (the sheet's is what reaches). */
vi.mock('../../src/render/gpu/resample', () => ({
  mappedPicture: (
    _device: unknown,
    input: Fake,
    _map: unknown,
    size: { width: number; height: number },
  ) => {
    const data = new Float32Array(size.width * size.height * 4);
    for (let y = 0; y < size.height; y++) {
      for (let x = 0; x < size.width; x++) {
        const p = (y * size.width + x) * 4;
        data.set(input.data.subarray(0, 3), p);
        // Reaches fully in the middle, less toward the left and right.
        const edge = Math.min(x, size.width - 1 - x) / 6;
        data[p + 3] = Math.min(1, edge) * input.data[3];
      }
    }
    return { width: size.width, height: size.height, data };
  },
}));
vi.mock('../../src/render/gpu/pass', () => ({
  runPixelPass: (
    _device: unknown,
    pass: { name: string },
    input: Fake,
    _values: unknown,
    options?: { pictures?: Record<string, Fake> },
  ) => {
    const data = input.data.slice();
    if (pass.name === 'white') data.fill(1);
    else if (pass.name === 'transform fill opaque') {
      const sheet = options?.pictures?.sheet as Fake;
      for (let p = 0; p < input.width * input.height; p++)
        if (outside(sheet.data[p * 4 + 3])) data[p * 4 + 3] = 1;
    } else throw new Error(pass.name);
    return { ...input, data };
  },
}));
vi.mock('../../src/render/gpu/picture', () => ({
  closePicture: () => {},
  floatsOf: async (_device: unknown, picture: Fake) => picture.data.slice(),
}));
/** The box round where the sheet doesn't reach, as the GPU's test finds it. */
vi.mock('../../src/render/gpu/bounds', () => ({
  testedBoxesOf: async (
    _device: unknown,
    picture: Fake,
    test: { name: string },
  ) => {
    if (test.name !== 'transform hole box') throw new Error(test.name);
    let left = picture.width;
    let top = picture.height;
    let right = 0;
    let bottom = 0;
    for (let y = 0; y < picture.height; y++)
      for (let x = 0; x < picture.width; x++) {
        if (!outside(picture.data[(y * picture.width + x) * 4 + 3])) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x + 1);
        bottom = Math.max(bottom, y + 1);
      }
    const sure = right
      ? { x: left, y: top, width: right - left, height: bottom - top }
      : null;
    return { sure, maybe: null };
  },
}));
vi.mock('../../src/render/gpu/patch-match', () => ({
  /** Where to fill in the box: 1 where the sheet doesn't reach. */
  holeOnGpu: (_device: unknown, sheet: Fake, box: PixelBox) => {
    const hole = new Uint8Array(box.width * box.height);
    for (let y = 0; y < box.height; y++)
      for (let x = 0; x < box.width; x++) {
        const p = ((y + box.y) * sheet.width + x + box.x) * 4;
        hole[y * box.width + x] = outside(sheet.data[p + 3]) ? 1 : 0;
      }
    return { hole, destroy: () => {} };
  },
  gpuFill: (
    _device: unknown,
    area: Fake,
    box: PixelBox,
    { hole }: { hole: Uint8Array },
    avoid: unknown,
    sampled: PixelBox | null,
    seed: number,
  ) => {
    calls.fill = { area, box, hole, avoid, sampled, seed };
    // Fills the hole with a mark, as the fill writes the area in place.
    for (let y = 0; y < box.height; y++)
      for (let x = 0; x < box.width; x++) {
        if (!hole[y * box.width + x]) continue;
        const p = ((y + box.y) * area.width + x + box.x) * 4;
        area.data.set([0.25, 0.5, 0.75, 0.3], p);
      }
    return { width: box.width, height: box.height, data: new Float32Array(0) };
  },
}));

const { gpuTransform } = await import('../../src/layers/transform/gpu');

describe('Straighten with Fill on the GPU', () => {
  it('fills where the turned sheet does not reach from the whole picture, opaque there', async () => {
    const input = {
      width: 40,
      height: 30,
      data: new Float32Array(40 * 30 * 4).fill(0.6),
    };
    const out = (await gpuTransform(
      input as never,
      {
        rotate: '0',
        flipH: false,
        flipV: false,
        angle: 8,
        edges: 'fill',
        background: 'transparent',
      } as never,
      { device: {}, status: () => {}, scale: 1 } as never,
    )) as unknown as Fake;
    const fill = calls.fill;
    expect(fill).toBeDefined();
    if (!fill) return;
    const { width, height } = out;
    // From anywhere in the picture, nothing avoided, the layer's one seed.
    expect(fill.sampled).toEqual({ x: 0, y: 0, width, height });
    expect(fill.avoid).toBeUndefined();
    expect(fill.seed).toBe(1);
    let holes = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        const edge = Math.min(x, width - 1 - x) / 6;
        const inHole = outside(Math.min(1, edge));
        const { box } = fill;
        const inBox =
          x >= box.x &&
          x < box.x + box.width &&
          y >= box.y &&
          y < box.y + box.height;
        const marked = inBox && fill.hole[(y - box.y) * box.width + x - box.x];
        expect(Boolean(marked)).toBe(inHole);
        const color = Array.from(out.data.subarray(p * 4, p * 4 + 4));
        if (inHole) {
          holes++;
          expect(color).toEqual([0.25, 0.5, 0.75, 1]);
        } else {
          expect(color.slice(0, 3).map((v) => Math.fround(v))).toEqual(
            [0.6, 0.6, 0.6].map(Math.fround),
          );
          expect(color[3]).toBeCloseTo(Math.min(1, edge) * 0.6, 6);
        }
      }
    }
    expect(holes).toBeGreaterThan(0);
  });
});
