import { beforeEach, describe, expect, it, vi } from 'vitest';

import { assetPicture } from '../../src/render/gpu/asset-pictures';
import {
  assetTableBytes,
  forgetAssetTable,
  letGoAssetTables,
} from '../../src/render/gpu/asset-tables';
import { emptyPool, pooledPictureBytes } from '../../src/render/gpu/picture';
import { assets } from '../../src/render/state';

/*
 * An asset's pixels go up to the GPU once per device and are kept beside
 * its tables (`GpuContext.asset`, WP2a): under the same memory budget, let
 * go when the asset changes; whoever asks only reads it.
 */

// The asset's file read onto the GPU: a picture the asset's size, counted;
// `meanwhile` runs while it is read.
const decoded = vi.hoisted(() => ({
  count: 0,
  meanwhile: null as (() => void) | null,
}));
vi.mock('../../src/render/assets', async () => {
  const { pictureOfBitmap } = await import('../../src/render/gpu/picture');
  return {
    pictureOfAssetFile: async (device: GPUDevice) => {
      decoded.count++;
      decoded.meanwhile?.();
      return pictureOfBitmap(device, { width: 8, height: 4 } as ImageBitmap);
    },
  };
});

/** A device that does nothing but count the pictures it is given. */
function deviceOf() {
  const uploads: number[] = [];
  const device = {
    limits: { maxTextureDimension2D: 16384 },
    createTexture: ({ size }: { size: [number, number] }) => ({
      width: size[0],
      height: size[1],
      createView: () => ({}),
      destroy() {},
    }),
    queue: {
      copyExternalImageToTexture() {
        uploads.push(1);
      },
    },
  } as unknown as GPUDevice;
  return { device, uploads };
}

const hold = (id: string) =>
  assets.set(id, {
    blob: new Blob(),
    bitmap: null,
    decoding: null,
    used: 0,
  });

describe("an asset's picture on the GPU", () => {
  beforeEach(() => {
    for (const id of ['a', 'b']) {
      forgetAssetTable(id);
      assets.delete(id);
    }
    emptyPool();
    decoded.count = 0;
    decoded.meanwhile = null;
  });

  it('goes up once and is used again', async () => {
    const { device, uploads } = deviceOf();
    hold('a');
    const first = await assetPicture(device, 'a');
    const again = await assetPicture(device, 'a');
    expect(first).not.toBeNull();
    expect(again).toBe(first);
    expect(uploads).toHaveLength(1);
    expect(decoded.count).toBe(1);
    // RGBA floats: 16 bytes a pixel, counted in the engine's budget.
    expect(assetTableBytes()).toBe(8 * 4 * 16);
  });

  it('is nothing for an asset the worker does not hold', async () => {
    const { device } = deviceOf();
    expect(await assetPicture(device, 'gone')).toBeNull();
  });

  it('is let go when the asset changes, and goes up again', async () => {
    const { device, uploads } = deviceOf();
    hold('a');
    await assetPicture(device, 'a');
    forgetAssetTable('a');
    expect(assetTableBytes()).toBe(0);
    // Its texture is kept for the next picture of its size.
    expect(pooledPictureBytes()).toBe(8 * 4 * 16);
    await assetPicture(device, 'a');
    expect(uploads).toHaveLength(2);
  });

  it('is let go under the memory budget, least recently used first', async () => {
    const { device, uploads } = deviceOf();
    hold('a');
    hold('b');
    await assetPicture(device, 'a');
    await assetPicture(device, 'b');
    await assetPicture(device, 'a');
    expect(letGoAssetTables(1)).toBe(8 * 4 * 16);
    expect(assetTableBytes()).toBe(8 * 4 * 16);
    // 'a' was used last: still kept; 'b' goes up again.
    await assetPicture(device, 'a');
    expect(uploads).toHaveLength(2);
    await assetPicture(device, 'b');
    expect(uploads).toHaveLength(3);
  });

  it('is not kept when the asset went while it was decoded', async () => {
    const { device } = deviceOf();
    hold('b');
    decoded.meanwhile = () => assets.delete('b');
    expect(await assetPicture(device, 'b')).not.toBeNull();
    expect(assetTableBytes()).toBe(0);
  });
});
