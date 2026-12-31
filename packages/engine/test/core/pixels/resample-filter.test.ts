import { describe, expect, it } from 'vitest';

import {
  RESAMPLE_METHODS,
  type RgbaPixels,
  resamplePixels,
} from '../../../src/core/pixels/resample-filter';

/** A picture made from a function of each pixel's place. */
function picture(
  width: number,
  height: number,
  color: (x: number, y: number) => [number, number, number, number],
): RgbaPixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.set(color(x, y), (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

const at = (p: RgbaPixels, x: number, y: number) => [
  ...p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4),
];

describe('resamplePixels', () => {
  it('keeps one color one color, every way, either way', () => {
    const flat = picture(9, 7, () => [200, 100, 50, 255]);
    for (const method of RESAMPLE_METHODS) {
      for (const [w, h] of [
        [20, 15],
        [4, 3],
      ]) {
        const made = resamplePixels(flat, w, h, method);
        expect([made.width, made.height]).toEqual([w, h]);
        expect(at(made, 1, 1)).toEqual([200, 100, 50, 255]);
      }
    }
  });

  it('Nearest Neighbor repeats pixels', () => {
    const two = picture(2, 1, (x) => (x ? [0, 0, 255, 255] : [255, 0, 0, 255]));
    const made = resamplePixels(two, 4, 1, 'nearest');
    expect([at(made, 0, 0), at(made, 1, 0), at(made, 3, 0)]).toEqual([
      [255, 0, 0, 255],
      [255, 0, 0, 255],
      [0, 0, 255, 255],
    ]);
  });

  it('reduces fine stripes to their gray, not to stripes', () => {
    const stripes = picture(64, 64, (x) =>
      x % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255],
    );
    const made = resamplePixels(stripes, 16, 16, 'bicubic-sharper');
    for (const x of [3, 8, 12]) {
      expect(Math.abs(at(made, x, 8)[0] - 128)).toBeLessThan(4);
    }
  });

  it('keeps an edge’s color where clear pixels meet it', () => {
    const half = picture(8, 1, (x) =>
      x < 4 ? [255, 0, 0, 255] : [0, 0, 0, 0],
    );
    const made = resamplePixels(half, 16, 1, 'bicubic');
    const edge = at(made, 8, 0);
    expect(edge[3]).toBeGreaterThan(0);
    expect(edge[3]).toBeLessThan(255);
    expect(edge[0]).toBe(255);
  });

  it('Preserve Details enlarges an edge sharper than Bicubic Smoother, less with Reduce Noise', () => {
    const step = picture(8, 4, (x) =>
      x < 4 ? [40, 40, 40, 255] : [220, 220, 220, 255],
    );
    const slope = (
      method: 'preserve-details' | 'bicubic-smoother',
      noise = 0,
    ) => {
      const made = resamplePixels(step, 32, 16, method, noise);
      return at(made, 17, 8)[0] - at(made, 14, 8)[0];
    };
    expect(slope('preserve-details')).toBeGreaterThan(
      slope('bicubic-smoother'),
    );
    expect(slope('preserve-details', 100)).toBeLessThan(
      slope('preserve-details'),
    );
  });
});
