import { describe, expect, it } from 'vitest';

import {
  areaPixels,
  fitSide,
  PREVIEW_FROM,
  PREVIEW_SIDE,
  previewScaleOf,
  scaledSize,
  THUMBNAIL_SIZE,
  thumbnailSizeOf,
} from '../../../src/render/screen/copy-sizes';

/*
 * The sizes of a picture's smaller copies: the preview a large photo is
 * computed on first, the thumbnail, a frame for the screen, the part an
 * agent measures. The 8-bit engine (`previews.ts`, `encode.ts`,
 * `frames.ts`) and the GPU parts (`gpu/copies.ts`) both take them from
 * here, so the two make copies of the same size.
 */

describe('preview copy', () => {
  it('is the photo itself up to 2560 px on the long side', () => {
    expect(PREVIEW_FROM).toBe(2560);
    expect(previewScaleOf({ width: 2560, height: 1440 })).toBe(1);
    expect(previewScaleOf({ width: 900, height: 2560 })).toBe(1);
  });

  it('is 2048 px on the long side past that', () => {
    expect(PREVIEW_SIDE).toBe(2048);
    const scale = previewScaleOf({ width: 6000, height: 4000 });
    expect(scale).toBeCloseTo(2048 / 6000, 12);
    expect(scaledSize({ width: 6000, height: 4000 }, scale)).toEqual({
      width: 2048,
      height: 1365,
    });
    const tall = previewScaleOf({ width: 3000, height: 2561 });
    expect(scaledSize({ width: 3000, height: 2561 }, tall)).toEqual({
      width: 2048,
      height: 1748,
    });
  });

  it('keeps at least a pixel a side', () => {
    expect(scaledSize({ width: 40000, height: 3 }, 2048 / 40000)).toEqual({
      width: 2048,
      height: 1,
    });
  });
});

describe('thumbnail', () => {
  it('fits 176 px, never enlarged', () => {
    expect(THUMBNAIL_SIZE).toBe(176);
    expect(thumbnailSizeOf({ width: 6000, height: 4000 })).toEqual({
      width: 176,
      height: 117,
    });
    expect(thumbnailSizeOf({ width: 300, height: 900 })).toEqual({
      width: 59,
      height: 176,
    });
    expect(thumbnailSizeOf({ width: 120, height: 80 })).toEqual({
      width: 120,
      height: 80,
    });
  });
});

describe('a copy fit to a side', () => {
  it('is the size itself with no side given or a larger one', () => {
    expect(fitSide({ width: 640, height: 480 }, 0)).toEqual({
      width: 640,
      height: 480,
    });
    expect(fitSide({ width: 640, height: 480 }, 640)).toEqual({
      width: 640,
      height: 480,
    });
  });

  it('reads a size whose sides are getters, as an ImageBitmap’s are', () => {
    // An ImageBitmap's width and height live on its prototype: a spread of it has neither.
    class Bitmap {
      get width() {
        return 640;
      }
      get height() {
        return 480;
      }
    }
    expect(fitSide(new Bitmap(), 0)).toEqual({ width: 640, height: 480 });
    expect(fitSide(new Bitmap(), 2048)).toEqual({ width: 640, height: 480 });
  });

  it('shrinks the long side to it', () => {
    expect(fitSide({ width: 640, height: 480 }, 320)).toEqual({
      width: 320,
      height: 240,
    });
    expect(fitSide({ width: 1000, height: 3 }, 100)).toEqual({
      width: 100,
      height: 1,
    });
  });
});

describe('a part in whole pixels', () => {
  it('rounds both edges, so a part at its own size is the picture’s pixels', () => {
    expect(
      areaPixels(
        { x: 0.1, y: 0.25, width: 0.5, height: 0.5 },
        { width: 101, height: 40 },
      ),
    ).toEqual({ x: 10, y: 10, width: 51, height: 20 });
  });

  it('is the whole picture for the whole area', () => {
    expect(
      areaPixels(
        { x: 0, y: 0, width: 1, height: 1 },
        { width: 333, height: 77 },
      ),
    ).toEqual({ x: 0, y: 0, width: 333, height: 77 });
  });

  it('keeps at least a pixel', () => {
    expect(
      areaPixels(
        { x: 0.5, y: 0.5, width: 0, height: 0 },
        { width: 10, height: 10 },
      ),
    ).toEqual({ x: 5, y: 5, width: 1, height: 1 });
  });
});
