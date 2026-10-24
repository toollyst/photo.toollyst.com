import { describe, expect, it } from 'vitest';

import { newPicture } from '../../src/render/gpu/picture';

/*
 * RT-107: a picture larger than the GPU's textures (a 6000 px photo resized
 * to 400 %) is an error the step shows, never a texture the GPU refuses
 * (only logged) that then reads back as a clear picture. Until tiling lands
 * the GPU's side is the limit (high-bit-pipeline.md §3).
 */

/** A device that makes textures up to `side` px a side, counting them. */
function deviceOf(side: number) {
  const made: unknown[] = [];
  const device = {
    limits: { maxTextureDimension2D: side },
    createTexture(descriptor: unknown) {
      made.push(descriptor);
      return { width: 1, height: 1, destroy() {} };
    },
  } as unknown as GPUDevice;
  return { device, made };
}

describe('a GPU picture larger than the GPU', () => {
  it('is made when it fits', () => {
    const { device, made } = deviceOf(16384);
    newPicture(device, 16384, 2);
    expect(made).toHaveLength(1);
  });

  for (const [width, height] of [
    [24000, 16000],
    [100, 16385],
  ]) {
    it(`is an error at ${width} × ${height} px`, () => {
      const { device, made } = deviceOf(16384);
      expect(() => newPicture(device, width, height)).toThrow(
        /too large for the GPU engine/,
      );
      expect(made).toHaveLength(0);
    });
  }
});
