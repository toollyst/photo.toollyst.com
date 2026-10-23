import { describe, expect, it } from 'vitest';

import {
  apart,
  apartFromExact,
  farthest,
} from '../../src/render/bench-pictures';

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
