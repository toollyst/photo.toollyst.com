import { describe, expect, it } from 'vitest';

import {
  BLEND_MODES,
  blendColors,
  dissolveShare,
  isCanvasBlend,
  type Rgb,
} from '../../../src/core/color/blend-modes';
import { blendPixels } from '../../../src/core/color/blend-pixels';

const OTHERS = BLEND_MODES.map(({ value }) => value).filter(
  (mode) => !isCanvasBlend(mode),
);

/** So many pixels of every kind: clear, half and whole, dark to bright. */
function picture(count: number, seed: number) {
  const data = new Uint8ClampedArray(count * 4);
  let n = seed;
  for (let i = 0; i < data.length; i++) {
    n = (n * 1103515245 + 12345) & 0x7fffffff;
    data[i] = i % 4 === 3 && n % 3 ? [0, 255][n % 2] : (n >> 8) & 255;
  }
  return data;
}

describe('the modes the canvas lacks, on bytes', () => {
  it.each(OTHERS)('%s is its formula, put over what is below', (mode) => {
    const below = picture(4096, 7);
    const over = picture(4096, 99);
    const got = below.slice();
    blendPixels(got, over, 64, mode, 0.7, { y: 3, perPixel: 1, seed: 5 });
    for (let i = 0; i < below.length; i += 4) {
      const p = i / 4;
      const ab = below[i + 3] / 255;
      let as = (over[i + 3] / 255) * 0.7;
      if (mode === 'dissolve') {
        as = dissolveShare(p % 64, 3 + Math.floor(p / 64), 1, 5, as);
      }
      const ao = as + ab * (1 - as);
      expect(Math.abs(got[i + 3] - ao * 255)).toBeLessThanOrEqual(0.5);
      if (!ao) continue;
      const b = [...below.slice(i, i + 3)].map((v) => v / 255);
      const s = [...over.slice(i, i + 3)].map((v) => v / 255);
      const mix = blendColors(mode, b as unknown as Rgb, s as unknown as Rgb);
      for (let c = 0; c < 3; c++) {
        const mixed = Math.min(1, Math.max(0, mix[c]));
        const want =
          ((1 - as) * ab * b[c] + as * (1 - ab) * s[c] + as * ab * mixed) / ao;
        expect(Math.abs(got[i + c] - want * 255)).toBeLessThanOrEqual(1.01);
      }
    }
  });

  it('leaves what is under a clear layer as it was', () => {
    const below = picture(256, 3);
    const got = below.slice();
    blendPixels(got, new Uint8ClampedArray(1024), 16, 'divide', 1);
    expect(got).toEqual(below);
  });
});
