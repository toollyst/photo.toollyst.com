import { afterEach, describe, expect, it } from 'vitest';

import { distanceProgram, proofProgram } from '../../src/color/settings';
import { colorViewAsset } from '../../src/color/view';
import {
  type LutTable,
  lutAsset,
  lutFromFunction,
} from '../../src/core/color/lut';
import { gpuLut } from '../../src/layers/lut/gpu';
import { setAsset } from '../../src/render/assets';
import { setMemoryBudget, trim } from '../../src/render/cache';
import { BUFFER } from '../../src/render/gpu/flags';
import type { Picture } from '../../src/render/gpu/picture';
import { NO_SETTINGS } from '../../src/render/state';

/*
 * A LUT's table goes up to the GPU once and is used again (the user,
 * 2026-10-23): a big .cube (65³ is 3 MB of floats, 256³ is 201 MB) is too
 * costly to upload on every render of a slider drag. A different table goes
 * up; one past the GPU's limit is still the step's error.
 */

const STORAGE_LIMIT = 1024 ** 3;

/** A device that does nothing but count the tables it is given and lets go. */
function deviceOf(limit = STORAGE_LIMIT) {
  const uploads: number[] = [];
  const destroyed: number[] = [];
  const shaders: string[] = [];
  let made = 0;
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
    createTexture: () => ({
      width: 4,
      height: 4,
      createView: () => ({}),
      destroy() {},
    }),
    createBuffer({ usage }: GPUBufferDescriptor) {
      const id = made++;
      const storage = (usage & BUFFER.STORAGE) !== 0;
      return {
        storage,
        destroy: () => {
          if (storage) destroyed.push(id);
        },
      };
    },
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
      writeBuffer(
        buffer: { storage: boolean },
        _at: number,
        data: Float32Array,
      ) {
        if (buffer.storage) uploads.push(data.length);
      },
      submit() {},
    },
  } as unknown as GPUDevice;
  return { device, uploads, destroyed, shaders };
}

const input: Picture = {
  texture: { createView: () => ({}) } as unknown as GPUTexture,
  width: 4,
  height: 4,
};

const warm = lutFromFunction((r, g, b) => [r, g * 0.9, b * 0.8], 9);
const cool = lutFromFunction((r, g, b) => [r * 0.8, g, b], 9);

/** Keeps the table as an asset, as the editor does, and returns its id. */
function kept(table: LutTable) {
  const { id, blob } = lutAsset(table);
  setAsset(id, blob);
  return id;
}

const run = (device: GPUDevice, asset: string) =>
  gpuLut(input, { lut: { name: 'Look', asset } } as never, {
    ...NO_SETTINGS,
    device,
    scale: 1,
    status() {},
    photo: () => null,
    under: null,
  });

const ids: string[] = [];
afterEach(() => {
  for (const id of ids.splice(0)) setAsset(id, null);
  setMemoryBudget(1024 ** 3);
});

describe('a LUT on the GPU', () => {
  it('goes up once and is used again', async () => {
    const { device, uploads } = deviceOf();
    const asset = kept(warm);
    ids.push(asset);
    await run(device, asset);
    await run(device, asset);
    await run(device, asset);
    expect(uploads).toEqual([warm.data.length]);
  });

  it('goes up again when it is another table', async () => {
    const { device, uploads } = deviceOf();
    const one = kept(warm);
    const other = kept(cool);
    ids.push(one, other);
    await run(device, one);
    await run(device, other);
    await run(device, one);
    expect(uploads).toEqual([warm.data.length, cool.data.length]);
  });

  it('goes up on each device of its own', async () => {
    const first = deviceOf();
    const second = deviceOf();
    const asset = kept(warm);
    ids.push(asset);
    await run(first.device, asset);
    await run(second.device, asset);
    expect(first.uploads).toHaveLength(1);
    expect(second.uploads).toHaveLength(1);
  });

  it('is let go with its asset, and goes up again if it comes back', async () => {
    const { device, uploads, destroyed } = deviceOf();
    const asset = kept(warm);
    ids.push(asset);
    await run(device, asset);
    setAsset(asset, null);
    expect(destroyed).toHaveLength(1);
    kept(warm);
    await run(device, asset);
    expect(uploads).toHaveLength(2);
  });

  it('is let go under the render cache’s memory budget', async () => {
    const { device, uploads, destroyed } = deviceOf();
    const asset = kept(warm);
    ids.push(asset);
    await run(device, asset);
    trim();
    expect(destroyed).toHaveLength(0);
    setMemoryBudget(1);
    trim();
    expect(destroyed).toHaveLength(1);
    await run(device, asset);
    expect(uploads).toHaveLength(2);
  });

  it('is still an error past the GPU’s limit, and never kept', async () => {
    const { device, uploads } = deviceOf(64);
    const asset = kept(warm);
    ids.push(asset);
    await expect(run(device, asset)).rejects.toThrow(
      /too large for the GPU engine/,
    );
    await expect(run(device, asset)).rejects.toThrow(
      /too large for the GPU engine/,
    );
    expect(uploads).toHaveLength(0);
  });

  it('works a color view out per pixel, its program up once per settings', async () => {
    // The proof and the gamut warning (the user, 2026-10-23): no grid of
    // results, the profiles' steps for each pixel, kept as a LUT is.
    const { device, uploads, shaders } = deviceOf();
    const proof = colorViewAsset({}, 'colors');
    // Settings that resolve the same are the same view.
    expect(colorViewAsset({ intent: 'relative' }, 'colors').id).toBe(proof.id);
    const gamut = colorViewAsset({}, 'gamut');
    expect(gamut.id).not.toBe(proof.id);
    for (const { id, blob } of [proof, gamut]) {
      setAsset(id, blob);
      ids.push(id);
    }
    await run(device, proof.id);
    await run(device, proof.id);
    await run(device, gamut.id);
    await run(device, gamut.id);
    expect(uploads).toEqual([proofProgram().length, distanceProgram().length]);
    expect(shaders).toEqual(['proof', 'gamut warning']);
  });
});
