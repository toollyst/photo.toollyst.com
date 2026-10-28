import { describe, expect, it } from 'vitest';
import { finiteSample, MOST_HALF, MOST_HALF_BITS } from '../../src/core/finite';

/*
 * A file's floats as the engine works on them: NaN carries no light, ±∞
 * is past the most a half float holds; every finite value as it is.
 */

const floatOf = (bits: number) =>
  new Float32Array(Uint32Array.of(bits).buffer)[0];
const bitsOf = (value: number) =>
  new Uint32Array(Float32Array.of(value).buffer)[0];

describe('a sample as the engine works on it', () => {
  it('makes NaN of either sign 0', () => {
    for (const nan of [
      floatOf(0x7fc00000),
      floatOf(0xffc00000),
      floatOf(0x7f800001),
    ]) {
      expect(Number.isNaN(nan)).toBe(true);
      expect(Object.is(finiteSample(nan), 0)).toBe(true);
    }
  });

  it('makes ±∞ the most a half float holds, its sign kept', () => {
    expect(finiteSample(Number.POSITIVE_INFINITY)).toBe(65504);
    expect(finiteSample(Number.NEGATIVE_INFINITY)).toBe(-65504);
    expect(floatOf(MOST_HALF_BITS)).toBe(MOST_HALF);
  });

  it('keeps −0, subnormals and values past 65504', () => {
    expect(Object.is(finiteSample(-0), -0)).toBe(true);
    const tiny = floatOf(1);
    expect(bitsOf(finiteSample(tiny))).toBe(1);
    expect(bitsOf(finiteSample(floatOf(0x80000001)))).toBe(0x80000001);
    expect(finiteSample(1e30)).toBe(1e30);
    expect(finiteSample(-3.4e38)).toBe(-3.4e38);
    expect(finiteSample(65505)).toBe(65505);
    expect(finiteSample(0.25)).toBe(0.25);
  });
});
