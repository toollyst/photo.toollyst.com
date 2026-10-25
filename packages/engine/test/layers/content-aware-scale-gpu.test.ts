import { describe, expect, it } from 'vitest';

import { gpuContentAwareScale } from '../../src/layers/content-aware-scale/gpu';
import { skinOf } from '../../src/layers/content-aware-scale/plan';
import { BUFFER } from '../../src/render/gpu/flags';
import type { Picture } from '../../src/render/gpu/picture';
import type { GpuContext } from '../../src/render/gpu/renderer';
import * as before from '../filters/seam-carve-before';

/*
 * Content-aware Scale on the GPU engine: the picture read back once (rows
 * padded as a GPU pads them, in bands), the seams' maps and sizes handed
 * to the pass, and that pass, read as its WGSL reads them, gives the
 * pixels the carving on the CPU gives (`seam-carve-before.ts`).
 */

/** A device that holds pictures as floats, copies them out and keeps what each pass is given. */
function deviceOf(bandBytes: number) {
  const runs: { values: Float32Array; table: Float32Array }[] = [];
  let uniform: Float32Array | null = null;
  let table: Float32Array | null = null;
  const live = new Set<object>();
  const device = {
    limits: {
      maxTextureDimension2D: 16384,
      maxStorageBufferBindingSize: 1024 ** 3,
      maxBufferSize: bandBytes,
    },
    createTexture: ({ size }: { size: number[] }) => ({
      width: size[0],
      height: size[1],
      createView: () => ({}),
      destroy() {},
    }),
    createBuffer({ size, usage }: GPUBufferDescriptor) {
      const buffer = {
        usage,
        bytes: new ArrayBuffer(size),
        mapAsync: async () => {},
        getMappedRange() {
          return buffer.bytes;
        },
        destroy: () => live.delete(buffer),
      };
      live.add(buffer);
      return buffer;
    },
    createShaderModule: () => ({}),
    createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createBindGroup: () => ({}),
    createCommandEncoder: () => ({
      copyTextureToBuffer(
        { texture, origin }: { texture: FakeTexture; origin: number[] },
        {
          buffer,
          bytesPerRow,
        }: { buffer: { bytes: ArrayBuffer }; bytesPerRow: number },
        [width, rows]: number[],
      ) {
        const out = new Float32Array(buffer.bytes);
        for (let y = 0; y < rows; y++) {
          const at = (origin[1] + y) * texture.width * 4;
          out.set(
            texture.data.subarray(at, at + width * 4),
            (y * bytesPerRow) / 4,
          );
        }
      },
      beginComputePass: () => ({
        setPipeline() {},
        setBindGroup() {},
        dispatchWorkgroups() {
          if (uniform && table) runs.push({ values: uniform, table });
        },
        end() {},
      }),
      finish: () => ({}),
    }),
    queue: {
      writeBuffer(buffer: { usage: number }, _at: number, data: Float32Array) {
        if (buffer.usage & BUFFER.UNIFORM) uniform = data.slice();
        if (buffer.usage & BUFFER.STORAGE) table = data.slice();
      },
      submit() {},
    },
  } as unknown as GPUDevice;
  return { device, runs, live };
}

type FakeTexture = {
  data: Float32Array;
  width: number;
  height: number;
  createView: () => object;
};

/** The pass's WGSL in floats: `CARVE`'s `pixel` at (x, y). */
function passPixel(
  source: FakeTexture,
  { values, table }: { values: Float32Array; table: Float32Array },
  outHeight: number,
  x: number,
  y: number,
): number[] {
  const [acrossRows, downRows, downStart, width, height] = values;
  const load = (px: number, py: number) => {
    const cx = Math.max(0, Math.min(source.width - 1, px));
    const cy = Math.max(0, Math.min(source.height - 1, py));
    const p = (cy * source.width + cx) * 4;
    return Array.from(source.data.subarray(p, p + 4));
  };
  const mean = (a: number[], b: number[]) =>
    a.map((v, c) => Math.fround(Math.fround(v + b[c]) * 0.5));
  const across = (ax: number, ay: number) => {
    if (acrossRows === 0) return load(ax, ay);
    const row = Math.min(
      acrossRows - 1,
      Math.floor((ay * acrossRows) / height),
    );
    const e = table[row * width + ax];
    if (e < 0) return [0, 0, 0, 0];
    const a = load(e >> 1, ay);
    return e & 1 ? mean(a, load((e >> 1) + 1, ay)) : a;
  };
  if (downRows === 0) return across(x, y);
  const row = Math.min(downRows - 1, Math.floor((x * downRows) / width));
  const e = table[downStart + row * outHeight + y];
  if (e < 0) return [0, 0, 0, 0];
  const a = across(x, e >> 1);
  if (!(e & 1)) return a;
  return mean(a, across(x, Math.min((e >> 1) + 1, height - 1)));
}

/** A picture with plain stretches, steps and noise, some of it past 0–1. */
function texture(width: number, height: number): FakeTexture {
  const data = new Float32Array(width * height * 4);
  let s = 9;
  for (let i = 0; i < width * height; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const x = i % width;
    const noise = s / 2 ** 32;
    data[i * 4] = Math.floor((x * 4) / width) % 2 ? 0.85 : 0.2 + noise * 0.1;
    data[i * 4 + 1] = noise > 0.95 ? 1.3 : 0.5;
    data[i * 4 + 2] = Math.sin(i / 37) * 0.5 + 0.5;
    data[i * 4 + 3] = noise < 0.03 ? 0.4 : 1;
  }
  return { data, width, height, createView: () => ({}) };
}

const props = (width: number, height: number, protectSkin = false) => ({
  width,
  height,
  amount: 100,
  protectSkin,
  opacity: 100,
  blend: 'normal',
});

describe('content-aware scale on the GPU', () => {
  for (const [width, height, protectSkin] of [
    [70, 100, false],
    [100, 80, false],
    [130, 85, true],
    [60, 140, true],
  ] as const) {
    it(`carves ${width} × ${height} % as the CPU does${protectSkin ? ', skin kept' : ''}`, async () => {
      const source = texture(57, 41);
      // Bands of a few rows, each row padded to 256 bytes.
      const { device, runs, live } = deviceOf(256 * 7);
      const input = {
        texture: source,
        width: source.width,
        height: source.height,
      } as unknown as Picture;
      const out = await gpuContentAwareScale(
        input,
        props(width, height, protectSkin) as never,
        { device, status() {} } as unknown as GpuContext,
      );
      expect(live.size).toBe(0);
      expect(runs).toHaveLength(1);
      const want = before.contentAwareScale(
        {
          data: Float32Array.from(source.data, (v) => v * 255),
          width: source.width,
          height: source.height,
        },
        out.width,
        out.height,
        protectSkin ? skinOf : undefined,
      );
      expect([out.width, out.height]).toEqual([want.width, want.height]);
      let far = 0;
      for (let y = 0; y < out.height; y++) {
        for (let x = 0; x < out.width; x++) {
          const got = passPixel(source, runs[0], out.height, x, y);
          for (let c = 0; c < 4; c++) {
            const exact = want.data[(y * out.width + x) * 4 + c] / 255;
            far = Math.max(far, Math.abs(got[c] - exact));
          }
        }
      }
      expect(far).toBeLessThan(1e-6);
    });
  }
});
