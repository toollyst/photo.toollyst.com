import { describe, expect, it } from 'vitest';

// The equality of pixel arrays every package's tests use (`vitest-setup.mjs`).
describe('arrays of pixels', () => {
  const pixels = (n = 4096) =>
    Uint8ClampedArray.from({ length: n }, (_, i) => i % 251);

  it('are equal when they hold the same, a part of a larger one too', () => {
    expect(pixels()).toEqual(pixels());
    expect({ data: pixels() }).toStrictEqual({ data: pixels() });
    const all = Float32Array.of(9, 1, 2, Number.NaN, 9);
    expect(all.subarray(1, 4)).toEqual(Float32Array.of(1, 2, Number.NaN));
  });

  it('are not for one pixel, another length, another type or the other zero', () => {
    const other = pixels();
    other[4000]++;
    expect(pixels()).not.toEqual(other);
    expect(pixels(8)).not.toEqual(pixels(9));
    expect(Uint8Array.of(1, 2)).not.toStrictEqual(Uint8ClampedArray.of(1, 2));
    expect(Float32Array.of(0)).not.toEqual(Float32Array.of(-0));
    expect(() => expect(pixels()).toEqual(other)).toThrow();
  });
});
