import { afterEach, describe, expect, it } from 'vitest';

import {
  DESKTOP_CANVAS_LIMIT,
  fitScale,
  limitOnGpu,
  setCanvasLimit,
} from '../../src/render/canvas';

/*
 * A photo opens as large as both the canvas and the GPU hold, until the
 * engine draws in tiles: where the GPU is worked out on the processor its
 * textures are 8192 px a side, and a longer photo did not open at all.
 */
describe('the size a photo opens at', () => {
  afterEach(() => setCanvasLimit(DESKTOP_CANVAS_LIMIT));

  it('is its own up to the GPU’s side', () => {
    expect(fitScale(8192, 100, limitOnGpu(8192))).toBe(1);
    expect(fitScale(16384, 100, limitOnGpu(16384))).toBe(1);
  });

  it('is brought down to the GPU’s side past it', () => {
    expect(fitScale(10_000, 100, limitOnGpu(8192))).toBeCloseTo(0.8192);
    expect(fitScale(100, 10_000, limitOnGpu(8192))).toBeCloseTo(0.8192);
  });

  it('never passes what the canvas holds, whatever the GPU does', () => {
    setCanvasLimit({ pixels: 4096 * 4096, side: 8192 });
    expect(limitOnGpu(16384)).toEqual({ pixels: 4096 * 4096, side: 8192 });
  });
});
