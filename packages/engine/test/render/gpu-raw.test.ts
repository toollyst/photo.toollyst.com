import { afterEach, describe, expect, it } from 'vitest';

import {
  developRawFloats,
  packRawPixels,
  type RawPixels,
  rawDevelopPlan,
  rawGain,
} from '../../src/core/color/raw-develop';
import { gpuRaw } from '../../src/layers/raw/gpu';
import { setAsset } from '../../src/render/assets';
import { BUFFER } from '../../src/render/gpu/flags';
import type { Picture } from '../../src/render/gpu/picture';
import { NO_SETTINGS } from '../../src/render/state';

/*
 * A camera RAW develops on the GPU from its linear 16-bit values, never
 * through bytes (docs/high-bit-pipeline.md P2): the values go up once as a
 * table and each develop (a slider moved) only runs the pass. A RAW past
 * the GPU's buffer limit is developed in floats on the CPU instead
 * (`developRawFloats`), never an error and never bytes.
 */

/** A device that does nothing but keep what it is given. */
function deviceOf(limit = 1024 ** 3) {
  const uploads: Float32Array[] = [];
  const uniforms: Float32Array[] = [];
  const textures: Float32Array[] = [];
  const shaders: string[] = [];
  const pass = {
    setPipeline() {},
    setBindGroup() {},
    dispatchWorkgroups() {},
    end() {},
  };
  const device = {
    limits: {
      maxTextureDimension2D: 16384,
      maxStorageBufferBindingSize: limit,
    },
    createTexture: ({ size }: { size: number[] }) => ({
      width: size[0],
      height: size[1],
      createView: () => ({}),
      destroy() {},
    }),
    createBuffer: ({ usage }: GPUBufferDescriptor) => ({
      usage,
      destroy() {},
    }),
    createShaderModule: ({ label }: GPUShaderModuleDescriptor) => {
      shaders.push(label ?? '');
      return {};
    },
    createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createBindGroup: () => ({}),
    createCommandEncoder: () => ({
      beginComputePass: () => pass,
      finish: () => ({}),
    }),
    queue: {
      writeBuffer(buffer: { usage: number }, _at: number, data: Float32Array) {
        if (buffer.usage & BUFFER.STORAGE) uploads.push(data.slice());
        else uniforms.push(data.slice());
      },
      writeTexture(_where: unknown, data: Float32Array) {
        textures.push(data.slice());
      },
      submit() {},
    },
  } as unknown as GPUDevice;
  return { device, uploads, uniforms, textures, shaders };
}

const input = (width: number, height: number): Picture => ({
  texture: { createView: () => ({}) } as unknown as GPUTexture,
  width,
  height,
});

/** A RAW of a few colors, some past the roll-off once brought up. */
const scene: RawPixels = {
  width: 4,
  height: 2,
  data: Uint16Array.from([
    1000, 2000, 3000, 20000, 18000, 9000, 60000, 50000, 40000, 5, 6, 7, 30000,
    30000, 30000, 100, 4000, 65535, 12345, 23456, 34567, 0, 0, 0,
  ]),
};

const ids: string[] = [];
let count = 0;
/** Keeps `raw` as an asset, as the editor does, and returns its id. */
function kept(raw: RawPixels) {
  const id = `raw-${count++}`;
  setAsset(id, new Blob([packRawPixels(raw)]));
  ids.push(id);
  return id;
}

afterEach(() => {
  for (const id of ids.splice(0)) setAsset(id, null);
});

const settings = {
  auto: true,
  exposure: 0,
  highlights: 0,
  temperature: 0,
  tint: 0,
  pastWhite: false,
};

const run = (
  device: GPUDevice,
  linear: string,
  given: Partial<typeof settings> = {},
  size = { width: 4, height: 2 },
) =>
  gpuRaw(
    input(size.width, size.height),
    { ...settings, ...given, linear },
    {
      ...NO_SETTINGS,
      device,
      scale: 1,
      status() {},
      photo: () => null,
      under: null,
    },
  );

describe('a camera RAW on the GPU', () => {
  it('puts its 16-bit values up once and develops with the pass', async () => {
    const { device, uploads, shaders } = deviceOf();
    const id = kept(scene);
    await run(device, id);
    await run(device, id, { exposure: 1 });
    await run(device, id, { temperature: 40, highlights: -50 });
    expect(uploads).toHaveLength(1);
    // The camera's own values, nothing rounded or scaled to bytes.
    expect(Array.from(uploads[0])).toEqual(Array.from(scene.data));
    expect(shaders).toEqual(['raw develop']);
  });

  it('gives the pass the CPU develop’s own numbers', async () => {
    const { device, uniforms } = deviceOf();
    const id = kept(scene);
    const given = { exposure: 1.5, temperature: -30, tint: 20, highlights: 40 };
    await run(device, id, given, { width: 2, height: 1 });
    const plan = rawDevelopPlan(
      scene,
      { ...settings, ...given },
      { width: 2, height: 1 },
      () => rawGain(scene),
    );
    const [values] = uniforms;
    const expected = [
      scene.width,
      scene.height,
      plan.sx,
      plan.sy,
      plan.across,
      plan.down,
      plan.per,
      plan.wr,
      plan.wg,
      plan.wb,
      plan.knee,
    ];
    expected.forEach((value, i) => {
      expect(values[i]).toBeCloseTo(value, 6);
    });
  });

  it('develops in floats on the CPU past the GPU’s buffer limit', async () => {
    const { device, uploads, textures } = deviceOf(16);
    const id = kept(scene);
    const given = { exposure: 0.5, highlights: -20 };
    await run(device, id, given);
    expect(uploads).toHaveLength(0);
    expect(textures).toHaveLength(1);
    expect(Array.from(textures[0])).toEqual(
      Array.from(developRawFloats(scene, { ...settings, ...given })),
    );
  });

  it('never passes the picture on as if it were developed', async () => {
    const { device } = deviceOf();
    await expect(run(device, '')).rejects.toThrow(/no camera data/);
    await expect(run(device, 'gone')).rejects.toThrow(/data is missing/);
  });
});
