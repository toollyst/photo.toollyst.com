import { describe, expect, it } from 'vitest';

import {
  apart,
  apartFromExact,
  farthest,
  layerApart,
} from '../../../src/render/bench/bench-pictures';

describe('layerApart', () => {
  const levels = (...v: number[]) => Float32Array.from(v, (x) => x / 255);

  it('compares opaque colors as they are', () => {
    const bytes = Uint8ClampedArray.from([100, 50, 200, 255]);
    expect(layerApart(bytes, levels(100.4, 50, 202, 255)).max).toBe(2);
  });

  it('compares a pixel barely there as it shows, not by a color 8 bits cannot hold', () => {
    // A premultiplied canvas holds a color at alpha 1 as 0 or 255.
    const bytes = Uint8ClampedArray.from([255, 255, 0, 1]);
    const gpu = levels(239.13, 192.13, 123.7, 1.09);
    expect(layerApart(bytes, gpu).max).toBeLessThan(1);
    // A real difference where it shows is still one.
    const half = Uint8ClampedArray.from([200, 100, 50, 128]);
    expect(layerApart(half, levels(208, 100, 50, 128)).max).toBeCloseTo(4.4, 1);
  });

  it('reads the byte the canvas held, not the straight color it gave back', () => {
    // Held as 62 of 249 (62.94 rounded), given back as 63; 63 × 249 / 255
    // is 61.52, but what showed was 62.
    const bytes = Uint8ClampedArray.from([58, 90, 63, 249]);
    const gpu = levels(58.5, 90.5, 64.5, 248.84);
    expect(layerApart(bytes, gpu).max).toBeLessThan(1);
  });

  it('holds a color by the alpha the canvas held it at', () => {
    // 233.62 at 246.54 shows 225.87; the canvas held its color, rounded
    // to 234, at its alpha, rounded to 247: 226.66, held as 227. The
    // alpha is compared on its own.
    const bytes = Uint8ClampedArray.from([234, 188, 120, 247]);
    const gpu = levels(233.62, 187.63, 120.36, 246.54);
    expect(layerApart(bytes, gpu).max).toBeLessThan(1);
  });

  it('fails on a NaN from the GPU', () => {
    const bytes = Uint8ClampedArray.from([0, 0, 0, 0]);
    expect(layerApart(bytes, levels(Number.NaN, 0, 0, 0)).max).toBeNaN();
  });
});

/*
 * The parity bench's measures (G3): a NaN the GPU gives always fails; only
 * a NaN in the exact reference, marking a value it doesn't hold, is left
 * out (RT-47).
 */

const pixel = (...v: number[]) => Float32Array.from(v);

describe('farthest', () => {
  it('fails on a NaN in the GPU result, wherever the reference has one', () => {
    const gpu = pixel(Number.NaN, 0.5, 0.5, 1);
    expect(farthest(gpu, pixel(0.5, 0.5, 0.5, 1))).toBeNaN();
    expect(farthest(gpu, pixel(Number.NaN, 0.5, 0.5, 1))).toBeNaN();
  });

  it("leaves out what the reference doesn't hold", () => {
    expect(
      farthest(pixel(0.2, 0.5, 0.5, 1), pixel(Number.NaN, 0.5, 0.5, 1)),
    ).toBe(0);
    expect(farthest(pixel(0.2, 0.5, 0.5, 1), pixel(0.4, 0.5, 0.5, 1))).toBe(51);
  });
});

describe('apart', () => {
  const bytes = Uint8ClampedArray.from([128, 128, 128, 255]);

  it('fails on a NaN in the GPU result', () => {
    expect(apart(bytes, pixel(Number.NaN, 0.5, 0.5, 1))).toBeNaN();
  });

  it('measures the 8-bit result against an exact one, leaving out its NaN', () => {
    expect(apartFromExact(bytes, pixel(Number.NaN, 0.5, 0.5, 1))).toBe(0.5);
    expect(apartFromExact(bytes, pixel(0.5, 0.5, 0.5, 1))).toBe(0.5);
  });
});
