import { describe, expect, it } from 'vitest';

import { defringe, removeMatte } from '../../src/filters/matting';

/** Straight RGBA of `width` × `height` from a pixel function. */
const picture = (
  width: number,
  height: number,
  at: (x: number, y: number) => number[],
) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(at(x, y), (y * width + x) * 4);
  }
  return data;
};

describe('matting', () => {
  it('takes black back out of a soft edge drawn over black', () => {
    // Red at half strength over black: 128, 0, 0, alpha 128.
    const data = new Uint8ClampedArray([128, 0, 0, 128, 40, 40, 40, 255]);
    removeMatte(data, 0);
    expect([...data.slice(0, 4)]).toEqual([255, 0, 0, 128]);
    // Opaque pixels stay.
    expect([...data.slice(4)]).toEqual([40, 40, 40, 255]);
  });

  it('takes white back out of a soft edge drawn over white', () => {
    // Blue at a quarter over white: 191, 191, 255, alpha 64.
    const data = new Uint8ClampedArray([191, 191, 255, 64]);
    removeMatte(data, 255);
    expect(data[0]).toBeLessThan(4);
    expect(data[1]).toBeLessThan(4);
    expect(data[2]).toBe(255);
    expect(data[3]).toBe(64);
  });

  it('gives the edge the colors of those farther in, and no farther than its width', () => {
    // A red square on clear, its outer two pixels green (a fringe).
    const [w, h] = [40, 40];
    const data = picture(w, h, (x, y) => {
      if (x < 10 || x >= 30 || y < 10 || y >= 30) return [0, 0, 0, 0];
      const edge = x < 12 || x >= 28 || y < 12 || y >= 28;
      return edge ? [0, 255, 0, 255] : [255, 0, 0, 255];
    });
    const wide = new Uint8ClampedArray(data);
    defringe(wide, w, h, 3);
    const at = (pixels: Uint8ClampedArray, x: number, y: number) => [
      ...pixels.slice((y * w + x) * 4, (y * w + x) * 4 + 4),
    ];
    // The fringe is red now, still opaque.
    expect(at(wide, 10, 20)[0]).toBeGreaterThan(200);
    expect(at(wide, 10, 20)[1]).toBeLessThan(60);
    expect(at(wide, 10, 20)[3]).toBe(255);
    // Clear stays clear, the middle as it was.
    expect(at(wide, 2, 2)[3]).toBe(0);
    expect(at(wide, 20, 20)).toEqual([255, 0, 0, 255]);
    // One pixel wide leaves the fringe's inner pixel.
    const narrow = new Uint8ClampedArray(data);
    defringe(narrow, w, h, 1);
    expect(at(narrow, 11, 20)[1]).toBe(255);
  });
});
