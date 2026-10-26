import { describe, expect, it, vi } from 'vitest';
import { type BlurShape, deblurCorrection } from '../../src/filters/deblur';
import type { GatherPass } from '../../src/render/gpu/gather';
import type { PixelPass } from '../../src/render/gpu/pass';

/*
 * Smart Sharpen's Remove on the GPU (`layers/sharpen/deblur-gpu.ts`): its
 * passes, run as their WGSL reads (input 0 and 1 with edges held, the
 * values and the table as given), give the picture less what the CPU's
 * `deblurCorrection` adds, at full size and on the smaller copy, for a
 * lens and a motion blur.
 */

type Fake = { width: number; height: number; data: Float32Array };

const load = (picture: Fake, x: number, y: number) => {
  const cx = Math.max(0, Math.min(picture.width - 1, x));
  const cy = Math.max(0, Math.min(picture.height - 1, y));
  const p = (cy * picture.width + cx) * 4;
  return picture.data.subarray(p, p + 4);
};

type Values = Record<string, number>;

/** `BLUR`'s `blurred`: input's red by the disc or line. */
function blurred(
  input: Fake,
  v: Values,
  table: Float32Array,
  x: number,
  y: number,
) {
  let sum = 0;
  if (v.line === 0) {
    for (let k = 0; k <= 2 * v.r; k++) {
      const s = table[k];
      for (let dx = -s; dx <= s; dx++)
        sum += load(input, x + dx, y + k - v.r)[0];
    }
    return sum / v.count;
  }
  for (let k = 0; k < v.taps; k++) {
    const o = k * 6;
    const qx = x + table[o];
    const qy = y + table[o + 1];
    sum +=
      load(input, qx, qy)[0] * table[o + 2] +
      load(input, qx + 1, qy)[0] * table[o + 3] +
      load(input, qx, qy + 1)[0] * table[o + 4] +
      load(input, qx + 1, qy + 1)[0] * table[o + 5];
  }
  return sum;
}

const light = (c: ArrayLike<number>) =>
  (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) * 255;

const PIXELS: Record<
  string,
  (
    inputs: Fake[],
    v: Values,
    table: Float32Array,
    x: number,
    y: number,
    out: { width: number; height: number },
  ) => number[]
> = {
  'deblur start': ([input], v, _t, x, y, out) => {
    let value = 0;
    if (v.shrunk === 0) value = light(load(input, x, y));
    else {
      const x0 = Math.floor((x * v.width) / out.width);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * v.width) / out.width));
      const y0 = Math.floor((y * v.height) / out.height);
      const y1 = Math.max(
        y0 + 1,
        Math.floor(((y + 1) * v.height) / out.height),
      );
      let sum = 0;
      for (let j = y0; j < y1; j++)
        for (let i = x0; i < x1; i++) sum += light(load(input, i, j));
      value = sum / ((x1 - x0) * (y1 - y0));
    }
    return [value + v.floor, value + v.floor, 0, 1];
  },
  'deblur ratio': ([input], v, table, x, y) => {
    const c = load(input, x, y);
    return [
      c[1] / Math.max(1e-3, blurred(input, v, table, x, y)),
      c[0],
      c[1],
      1,
    ];
  },
  'deblur estimate': ([input], v, table, x, y) => {
    const c = load(input, x, y);
    const e = Math.min(
      255 + v.floor,
      Math.max(v.floor, c[1] * blurred(input, v, table, x, y)),
    );
    return [e, c[2], 0, 1];
  },
  'deblur undone grown': ([input, small], _v, _t, x, y, out) => {
    const at = (p: number, big: number, n: number) =>
      Math.min(n - 1, Math.max(0, ((p + 0.5) * n) / big - 0.5));
    const sx = at(x, out.width, small.width);
    const sy = at(y, out.height, small.height);
    const x0 = Math.floor(sx);
    const y0 = Math.floor(sy);
    const x1 = Math.min(small.width - 1, x0 + 1);
    const y1 = Math.min(small.height - 1, y0 + 1);
    const fx = sx - x0;
    const fy = sy - y0;
    const d = (i: number, j: number) => {
      const s = load(small, i, j);
      return s[0] - s[1];
    };
    const correction =
      d(x0, y0) * (1 - fx) * (1 - fy) +
      d(x1, y0) * fx * (1 - fy) +
      d(x0, y1) * (1 - fx) * fy +
      d(x1, y1) * fx * fy;
    const c = load(input, x, y);
    return [
      c[0] - correction / 255,
      c[1] - correction / 255,
      c[2] - correction / 255,
      c[3],
    ];
  },
};

function run(
  name: string,
  inputs: Fake[],
  width: number,
  height: number,
  values: Values,
  table: Float32Array,
): Fake {
  const pixel = PIXELS[name];
  if (!pixel) throw new Error(`No stand-in for ${name}`);
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      data.set(
        pixel(inputs, values, table, x, y, { width, height }),
        (y * width + x) * 4,
      );
  return { width, height, data };
}

vi.mock('../../src/render/gpu/gather', () => ({
  runGatherPass: (
    _device: unknown,
    pass: GatherPass,
    inputs: Fake[],
    width: number,
    height: number,
    values: Values = {},
    table = new Float32Array(0),
  ) => run(pass.name, inputs, width, height, values, table),
}));
vi.mock('../../src/render/gpu/pass', () => ({
  runPixelPass: (
    _device: unknown,
    pass: PixelPass,
    input: Fake,
    _values: Values,
    { pictures }: { pictures: Record<string, Fake> },
  ) => {
    if (pass.name !== 'deblur undone') throw new Error(pass.name);
    const { state } = pictures;
    const data = input.data.slice();
    for (let p = 0; p < input.width * input.height; p++) {
      const d = state.data[p * 4] - state.data[p * 4 + 1];
      for (let c = 0; c < 3; c++) data[p * 4 + c] -= d / 255;
    }
    return { ...input, data };
  },
}));
vi.mock('../../src/render/gpu/picture', () => ({ closePicture: () => {} }));

const { deblurredPicture } = await import(
  '../../src/layers/sharpen/deblur-gpu'
);

/** A soft-edged picture with texture, some of it past 0–1. */
function picture(width: number, height: number): Fake {
  const data = new Float32Array(width * height * 4);
  let s = 5;
  for (let p = 0; p < width * height; p++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const x = p % width;
    const edge = 1 / (1 + Math.exp(-(x - width / 2) / 2));
    const grain = (s / 2 ** 32 - 0.5) * 0.1;
    data[p * 4] = 0.1 + edge * 0.8 + grain;
    data[p * 4 + 1] = 0.2 + edge * 0.6 - grain;
    data[p * 4 + 2] = 0.05 + edge * 1.1 + grain;
    data[p * 4 + 3] = 1 - (p % 7) * 0.05;
  }
  return { width, height, data };
}

describe('Smart Sharpen Remove on the GPU', () => {
  const shapes: [string, BlurShape][] = [
    ['lens at full size', { kind: 'lens', radius: 2.6 }],
    ['motion at full size', { kind: 'motion', length: 7, angle: 30 }],
    ['lens on a smaller copy', { kind: 'lens', radius: 11 }],
    ['motion on a smaller copy', { kind: 'motion', length: 26, angle: -120 }],
  ];
  for (const [name, shape] of shapes) {
    it(`takes away what the CPU's deconvolution adds: ${name}`, () => {
      const input = picture(57, 43);
      const out = deblurredPicture(
        {} as GPUDevice,
        input as never,
        shape,
      ) as unknown as Fake;
      const lightOf = new Float32Array(input.width * input.height);
      for (let p = 0; p < lightOf.length; p++)
        lightOf[p] = light(input.data.subarray(p * 4, p * 4 + 4));
      const correction = deblurCorrection(
        lightOf,
        input.width,
        input.height,
        shape,
      );
      let apart = 0;
      let most = 0;
      for (let p = 0; p < lightOf.length; p++) {
        most = Math.max(most, Math.abs(correction[p]));
        for (let c = 0; c < 4; c++) {
          const want =
            c === 3
              ? input.data[p * 4 + 3]
              : input.data[p * 4 + c] - correction[p] / 255;
          apart = Math.max(apart, Math.abs(out.data[p * 4 + c] - want));
        }
      }
      // It does undo something, and the same: floats' rounding apart.
      expect(most).toBeGreaterThan(1);
      expect(apart).toBeLessThan(1e-5);
    });
  }
});
