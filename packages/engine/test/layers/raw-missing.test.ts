import { describe, expect, it } from 'vitest';

import type { RenderContext } from '../../src/layers/define';
import { renderRaw } from '../../src/layers/raw/render';
import { setAsset } from '../../src/render/assets';

/*
 * RT-45: a Camera RAW step without camera data it can read, whether it
 * names none or names data that is gone, is an error the step shows, never
 * the 8-bit preview passed on as if it were developed.
 */

const input = { width: 4, height: 3 } as ImageBitmap;
const context = { status: () => {} } as unknown as RenderContext;
const props = {
  linear: '',
  auto: true,
  exposure: 0,
  highlights: 0,
  temperature: 0,
  tint: 0,
  pastWhite: false,
};

describe('Camera RAW without its camera data', () => {
  it('is an error when it names no camera data', async () => {
    await expect(renderRaw(input, props, context)).rejects.toThrow(
      /camera data/i,
    );
  });

  it('is an error when the camera data it names is missing', async () => {
    await expect(
      renderRaw(input, { ...props, linear: 'gone' }, context),
    ).rejects.toThrow(/camera data/i);
  });

  it('is an error when the camera data it names cannot be read', async () => {
    setAsset('broken', new Blob([new Uint8Array(20)]));
    await expect(
      renderRaw(input, { ...props, linear: 'broken' }, context),
    ).rejects.toThrow(/camera data/i);
    setAsset('broken', null);
  });
});
