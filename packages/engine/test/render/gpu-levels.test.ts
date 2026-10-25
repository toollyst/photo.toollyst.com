import { describe, expect, it } from 'vitest';

import { nearestLevelOfBits } from '../../src/render/gpu/levels';

/*
 * The GPU reads a picture for a model in 8 bits from the floats' bits
 * (`levelsOf`): the byte must be the one the CPU stored before, a
 * Uint8ClampedArray of `v × 255`, for every float, near every level and
 * every half level above all, where rounding could slip.
 */

const float = new Float32Array(1);
const bits = new Uint32Array(float.buffer);
const bitsOf = (v: number) => {
  float[0] = v;
  return bits[0];
};
const clamped = new Uint8ClampedArray(1);
/** What the CPU stored: the float times 255, as a Uint8ClampedArray takes it. */
const byteOf = (b: number) => {
  bits[0] = b;
  clamped[0] = float[0] * 255;
  return clamped[0];
};

describe('the nearest level from a float’s bits', () => {
  it('is the byte a Uint8ClampedArray stores, around every level and half level', () => {
    let apart = 0;
    let tried = 0;
    for (let k = 0; k <= 510; k++) {
      const at = bitsOf(k / 510);
      for (let d = -300; d <= 300; d++) {
        const b = at + d;
        if (b < 0) continue;
        tried++;
        if (nearestLevelOfBits(b) !== byteOf(b)) apart++;
      }
    }
    expect(tried).toBeGreaterThan(300_000);
    expect(apart).toBe(0);
  });

  it('is the byte for any float, past 0–1 and not a number too', () => {
    let apart = 0;
    let seed = 11;
    for (let i = 0; i < 1_000_000; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      // Mostly 0–1 (bits under 0x3f800000), some anything.
      const b = i % 4 ? seed % 0x3f800001 : seed;
      if (nearestLevelOfBits(b) !== byteOf(b)) apart++;
    }
    for (const v of [0, -0, 1, -1, 2, 1e-45, 1e-40, 1 / 510, 0.5, 1e30]) {
      if (nearestLevelOfBits(bitsOf(v)) !== byteOf(bitsOf(v))) apart++;
    }
    for (const b of [0x7f800000, 0xff800000, 0x7fc00000, 0xffc00000, 1]) {
      if (nearestLevelOfBits(b) !== byteOf(b)) apart++;
    }
    expect(apart).toBe(0);
  });
});
