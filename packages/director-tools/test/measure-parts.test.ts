import { describe, expect, test } from 'vitest';

import { sortFloats } from '../src/check/scales';
import { shareOf } from '../src/check/tells';

describe('sorting floats by their bits', () => {
  test('puts every NaN last, of either sign, as comparing does', () => {
    const negativeNaN = new Float32Array(
      new Uint32Array([0xffc00001]).buffer,
    )[0];
    for (const length of [4096, 9000]) {
      const list = Float32Array.from({ length }, (_, i) =>
        i % 11 === 0
          ? i % 2
            ? Number.NaN
            : negativeNaN
          : Math.sin(i) * 10 ** ((i % 7) - 3),
      );
      // The bits say so: one of them is a NaN with its sign bit set.
      expect(
        new Uint32Array(list.buffer).some(
          (bits) => bits >>> 31 && (bits & 0x7fffffff) > 0x7f800000,
        ),
      ).toBe(true);
      const sorted = sortFloats(Float32Array.from(list));
      const compared = list.sort();
      expect([...sorted].every((v, i) => Object.is(v, compared[i]))).toBe(true);
    }
  });
});

describe('a share of the picture', () => {
  test('is to a hundredth, and some is never none', () => {
    expect(shareOf(0)).toBe(0);
    expect(shareOf(0.001)).toBe(0.01);
    expect(shareOf(0.004)).toBe(0.01);
    expect(shareOf(0.316)).toBe(0.32);
    expect(shareOf(1)).toBe(1);
  });
});
