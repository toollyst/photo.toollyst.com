/*
 * What a picture's file holds that carries no light, as the engine works
 * on it: NaN is no light (0), and ±∞ (a half float's "past 65504") the
 * most a half float holds, ±65504. Every finite value stays as it is: −0,
 * subnormals, and floats past 65504 too. The file is left as it is (its
 * decoders give back its bits); only what the engine works on is cleaned,
 * once, where it comes in, as the file's own values: before a conversion
 * into the working space on this thread (`color/working-space.ts`, as a
 * curve makes something of NaN), else as it goes up to the GPU
 * (`render/gpu/math/finite.ts`). So a blur, a resample or a merge never
 * spreads a NaN or makes one of ∞ − ∞.
 */

/** The largest finite half float: what ±∞ becomes. */
export const MOST_HALF = 65504;

/** `MOST_HALF`'s bits as a 32-bit float. */
export const MOST_HALF_BITS = 0x477fe000;

/** A sample as the engine works on it. */
export function finiteSample(value: number): number {
  if (Number.isNaN(value)) return 0;
  if (value === Number.POSITIVE_INFINITY) return MOST_HALF;
  if (value === Number.NEGATIVE_INFINITY) return -MOST_HALF;
  return value;
}
