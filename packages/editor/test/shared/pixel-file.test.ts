import { floatsOfBytes, writeFloatTiff } from '@photo/engine';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { pixelFileData } from '../../src/shared/lib/pixel-file';

/*
 * The window reads the pixel files the render worker makes (a mask for
 * measuring a selection, its bounds, a Photoshop file's channels): a mask
 * is one float a pixel (RT-140), and reads as the alpha it was, over
 * black, as its canvas drew it.
 */

/** The bit of ImageData the reader makes, where Node has none. */
class NodeImageData {
  constructor(
    readonly data: Uint8ClampedArray,
    readonly width: number,
    readonly height: number,
  ) {}
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a pixel file in the window', () => {
  it('reads a one-sample mask as its alpha over black', async () => {
    vi.stubGlobal('ImageData', NodeImageData);
    const alpha = Uint8ClampedArray.from({ length: 64 }, (_, i) => i * 4);
    const mask = await writeFloatTiff({
      width: 8,
      height: 8,
      data: floatsOfBytes(alpha),
      samples: 1,
    });
    const { width, height, data } = await pixelFileData(mask);
    expect([width, height]).toEqual([8, 8]);
    for (let p = 0; p < 64; p++) {
      expect([...data.subarray(p * 4, p * 4 + 4)]).toEqual([0, 0, 0, p * 4]);
    }
  });

  it('reads RGBA as it was', async () => {
    vi.stubGlobal('ImageData', NodeImageData);
    const rgba = Uint8ClampedArray.from({ length: 4 * 16 }, (_, i) => i * 3);
    const file = await writeFloatTiff({
      width: 4,
      height: 4,
      data: floatsOfBytes(rgba),
    });
    expect([...(await pixelFileData(file)).data]).toEqual([...rgba]);
  });
});
