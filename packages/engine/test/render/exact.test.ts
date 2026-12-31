import { describe, expect, it } from 'vitest';

import {
  exactFaded,
  exactLinear,
  exactLuminance,
  exactShrunk,
} from '../../src/render/exact';
import { luminanceAsAlpha } from '../../src/render/mask/mask';

/*
 * The exact results the GPU parts are checked against: worked out in
 * floats, they must be what the 8-bit parts round.
 */

/** One RGBA pixel's floats. */
const pixel = (...rgba: number[]) => Float32Array.from(rgba);

describe('a linear gradient mask', () => {
  const at = (mask: Float32Array, width: number, x: number, y: number) =>
    mask[(y * width + x) * 4 + 3];

  it('is all in before the first point and none past the second', () => {
    const mask = exactLinear(10, 10, { x1: 0, y1: 2, x2: 0, y2: 8 });
    expect(at(mask, 10, 3, 0)).toBe(1);
    expect(at(mask, 10, 3, 9)).toBe(0);
    // Each pixel measured at its middle.
    expect(at(mask, 10, 3, 4)).toBeCloseTo(1 - 2.5 / 6, 6);
  });

  it('is nothing at all when its points meet, as a canvas paints nothing', () => {
    const mask = exactLinear(4, 4, { x1: 2, y1: 2, x2: 2, y2: 2 });
    expect(mask.every((v) => v === 0)).toBe(true);
  });
});

describe('brightness as a mask', () => {
  it('is what luminanceAsAlpha rounds', () => {
    const bytes = new Uint8ClampedArray([
      200, 100, 50, 255, 10, 250, 30, 128, 255, 255, 255, 7,
    ]);
    const exact = exactLuminance(Float32Array.from(bytes, (v) => v / 255));
    luminanceAsAlpha(bytes);
    for (let i = 3; i < bytes.length; i += 4) {
      expect(Math.abs(bytes[i] - exact[i] * 255)).toBeLessThanOrEqual(0.5);
    }
  });

  it('shows fully past white and not at all below black', () => {
    expect(exactLuminance(pixel(3, 2, 2.5, 1))[3]).toBe(1);
    expect(exactLuminance(pixel(-0.5, -0.1, 0, 1))[3]).toBe(0);
  });
});

describe('fading one picture into another', () => {
  const below = pixel(1, 0, 0, 1);
  const top = pixel(0, 0, 1, 0.5);

  it('mixes in premultiplied color', () => {
    const half = exactFaded(below, top, null, 50);
    // Alpha: 1 × 0.5 + 0.5 × 0.5; blue: 0.25 of 0.75.
    expect(half[3]).toBeCloseTo(0.75, 6);
    expect(half[2]).toBeCloseTo(1 / 3, 6);
    expect(half[0]).toBeCloseTo(2 / 3, 6);
  });

  it('cuts to clear without a top, by the mask', () => {
    const cut = exactFaded(below, null, pixel(0, 0, 0, 0.25), 100);
    expect(Array.from(cut)).toEqual([1, 0, 0, 0.75]);
  });
});

describe('a picture shrunk by area', () => {
  it('is the mean of four pixels at half size, by what shows of them', () => {
    // Opaque red, clear, half-there blue, opaque white.
    const out = exactShrunk(
      pixel(1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0.5, 1, 1, 1, 1),
      2,
      2,
      1,
      1,
    );
    expect(out[3]).toBeCloseTo(2.5 / 4, 6);
    expect(out[0]).toBeCloseTo(2 / 2.5, 6);
    expect(out[1]).toBeCloseTo(1 / 2.5, 6);
    expect(out[2]).toBeCloseTo(1.5 / 2.5, 6);
  });

  it('counts parts of pixels by how much each new pixel covers', () => {
    // 3 pixels to 2: each new one covers 1.5 of them.
    const out = exactShrunk(
      pixel(0, 0, 0, 1, 0.3, 0, 0, 1, 0.9, 0, 0, 1),
      3,
      1,
      2,
      1,
    );
    expect(out[0]).toBeCloseTo((0 + 0.3 * 0.5) / 1.5, 6);
    expect(out[4]).toBeCloseTo((0.3 * 0.5 + 0.9) / 1.5, 6);
    expect(out[3]).toBeCloseTo(1, 6);
  });

  it('keeps values past white and below black', () => {
    const out = exactShrunk(
      pixel(2.5, -0.5, 0, 1, 1.5, -0.1, 0, 1),
      2,
      1,
      1,
      1,
    );
    expect(out[0]).toBeCloseTo(2, 6);
    expect(out[1]).toBeCloseTo(-0.3, 6);
  });

  it('is clear where nothing shows', () => {
    expect([...exactShrunk(pixel(1, 1, 1, 0, 1, 1, 1, 0), 2, 1, 1, 1)]).toEqual(
      [0, 0, 0, 0],
    );
  });
  it('shrinks a part, `box`, by the mean of what each pixel covers in it', () => {
    // A 6 × 4 picture of different grays, the part (1, 1) 4 × 2 to 2 × 1:
    // each new pixel the mean of a 2 × 2 square of it.
    const gray = (x: number, y: number) => (x + y * 6) / 24;
    const data = new Float32Array(6 * 4 * 4);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 6; x++)
        data.set([gray(x, y), 0, 0, 1], (y * 6 + x) * 4);
    }
    const box = { x: 1, y: 1, width: 4, height: 2 };
    const out = exactShrunk(data, 6, 4, 2, 1, box);
    const mean = (x: number) =>
      (gray(x, 1) + gray(x + 1, 1) + gray(x, 2) + gray(x + 1, 2)) / 4;
    expect(out[0]).toBeCloseTo(mean(1), 6);
    expect(out[4]).toBeCloseTo(mean(3), 6);
    // The whole picture as its box is the picture shrunk.
    expect([
      ...exactShrunk(data, 6, 4, 3, 2, { x: 0, y: 0, width: 6, height: 4 }),
    ]).toEqual([...exactShrunk(data, 6, 4, 3, 2)]);
  });

  it('counts the parts of pixels a box with uneven edges covers', () => {
    // Across 0, 0.25, 0.5, 1; the box from 0.5 to 2.5: half of the first,
    // the second, half of the third.
    const out = exactShrunk(
      pixel(0, 0, 0, 1, 0.25, 0, 0, 1, 0.5, 0, 0, 1, 1, 0, 0, 1),
      4,
      1,
      1,
      1,
      { x: 0.5, y: 0, width: 2, height: 1 },
    );
    expect(out[0]).toBeCloseTo((0 * 0.5 + 0.25 + 0.5 * 0.5) / 2, 6);
    expect(out[3]).toBeCloseTo(1, 6);
  });
});
