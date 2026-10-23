import { describe, expect, it } from 'vitest';

import { gpuMaskOf } from '../../src/render/gpu/mask';
import type { Picture } from '../../src/render/gpu/picture';
import { type MaskValues, maskShape } from '../../src/render/mask';

/*
 * RT-44: a mask that reads something else (a layer to clip by, a pixel
 * mask's asset) and cannot find it is an error the step shows, never a
 * mask that shows the layer everywhere. Only `mask: 'none'` shows
 * everywhere.
 */

const values = (change: Partial<MaskValues>): MaskValues => ({
  mask: 'none',
  maskArea: { x: 0, y: 0, width: 1, height: 1 },
  maskLine: { x1: 0, y1: 0, x2: 1, y2: 1 },
  maskStrokes: [],
  maskLayer: '',
  maskPath: [],
  maskImage: '',
  maskSelection: null,
  maskFeather: 0,
  maskInvert: false,
  ...change,
});

const size = { width: 4, height: 3 };
const nothing = async () => null;
const noPixels = (): Promise<ImageBitmap> => {
  throw new Error('not read');
};

describe('a mask whose source is missing', () => {
  it('shows everywhere only when there is no mask', async () => {
    await expect(
      maskShape(values({ mask: 'none' }), size, noPixels, () => {}),
    ).resolves.toBeNull();
  });

  for (const [name, change] of [
    ['a layer to clip by that is gone', { mask: 'layer', maskLayer: 'gone' }],
    ['no layer to clip by', { mask: 'layer', maskLayer: '' }],
    ['pixels that are gone', { mask: 'pixels', maskImage: 'gone' }],
    ['no pixels', { mask: 'pixels', maskImage: '' }],
  ] as const) {
    it(`is an error for ${name} (8 bits)`, async () => {
      await expect(
        maskShape(values(change), size, noPixels, () => {}, {
          clip: nothing,
          asset: nothing,
        }),
      ).rejects.toThrow(/missing/);
    });

    it(`is an error for ${name} (GPU)`, async () => {
      const input = { width: 4, height: 3 } as Picture;
      await expect(
        gpuMaskOf({} as GPUDevice, values(change), input, () => {}, {
          clip: nothing,
          asset: nothing,
        }),
      ).rejects.toThrow(/missing/);
    });
  }
});
