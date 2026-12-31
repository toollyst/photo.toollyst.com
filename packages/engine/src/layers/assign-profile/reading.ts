import type { RgbSpaceId } from '../../color/profiles';
import {
  inverse,
  type Mat3,
  toLinear,
  toSrgb,
} from '../../core/color/color-space';
import {
  convertRgb,
  type RgbConversion,
  rgbConversion,
} from '../convert-profile/linear';

/*
 * Assign Profile: a picture opened by one profile, its file's numbers taken
 * for another's. Those numbers are had back first (`numbers`: none to do
 * when it was opened as sRGB), then read by the space's curve and
 * primaries: the other way round of Convert to Profile. Relative
 * colorimetric, every space here being white at D50. Pure.
 */

export type Reading = {
  /** sRGB to the numbers the file had; null when they are the same. */
  numbers: RgbConversion | null;
  /** The space's linear light to sRGB's. */
  matrix: Mat3;
  /** The space's curve: a gamma, or null for sRGB's. */
  gamma: number | null;
};

export function profileReading(space: RgbSpaceId, was: RgbSpaceId): Reading {
  const { matrix, gamma } = rgbConversion(space, 'relative');
  return {
    numbers: was === 'srgb' ? null : rgbConversion(was, 'relative'),
    matrix: inverse(matrix),
    gamma: gamma === null ? null : 1 / gamma,
  };
}

/** An sRGB color (0–1, any value) as it is once its file's numbers are the space's. */
export function readRgb(
  { numbers, matrix: m, gamma }: Reading,
  rgb: readonly number[],
): number[] {
  const light = (numbers ? convertRgb(numbers, rgb) : rgb).map((v) => {
    const size = Math.abs(v);
    return Math.sign(v) * (gamma === null ? toLinear(size) : size ** gamma);
  });
  return [0, 3, 6].map((row) => {
    const v = m[row] * light[0] + m[row + 1] * light[1] + m[row + 2] * light[2];
    return Math.sign(v) * toSrgb(Math.abs(v));
  });
}

/** Steps between black and white in the tables: finer than an 8-bit value's rounding, in the shadows too. */
const FINE = 1 << 16;

/** RGBA pixels read so, in place, alpha kept: each to the nearest whole value. */
export function readPixels(pixels: Uint8ClampedArray, reading: Reading) {
  const { numbers, matrix: m, gamma } = reading;
  const light = (v: number) => (gamma === null ? toLinear(v) : v ** gamma);
  const table = (of: (v: number) => number, last: number) =>
    Float32Array.from({ length: last + 1 }, (_, i) => of(i / last));
  const encoded = Uint8Array.from({ length: FINE + 1 }, (_, i) =>
    Math.round(255 * toSrgb(i / FINE)),
  );
  const clipped = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
  // Straight to the space's light, or through the numbers there were.
  const first = table(numbers ? toLinear : light, 255);
  const back = numbers?.matrix;
  const numbered =
    numbers &&
    table((v) => {
      const n = numbers.gamma === null ? toSrgb(v) : v ** numbers.gamma;
      return light(n);
    }, FINE);
  for (let i = 0; i < pixels.length; i += 4) {
    let r = first[pixels[i]];
    let g = first[pixels[i + 1]];
    let b = first[pixels[i + 2]];
    if (back && numbered) {
      const x = back[0] * r + back[1] * g + back[2] * b;
      const y = back[3] * r + back[4] * g + back[5] * b;
      const z = back[6] * r + back[7] * g + back[8] * b;
      r = numbered[Math.round(clipped(x) * FINE)];
      g = numbered[Math.round(clipped(y) * FINE)];
      b = numbered[Math.round(clipped(z) * FINE)];
    }
    pixels[i] =
      encoded[Math.round(clipped(m[0] * r + m[1] * g + m[2] * b) * FINE)];
    pixels[i + 1] =
      encoded[Math.round(clipped(m[3] * r + m[4] * g + m[5] * b) * FINE)];
    pixels[i + 2] =
      encoded[Math.round(clipped(m[6] * r + m[7] * g + m[8] * b) * FINE)];
  }
}
