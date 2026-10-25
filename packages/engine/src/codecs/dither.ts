import type { FloatPicture } from './float-picture';

/*
 * The float picture as 8 bits a sample, dithered so a smooth sky or
 * gradient shows no bands (docs/high-bit-pipeline.md G4): every sample cut
 * to 0–1, then rounded up or down by a threshold that changes from pixel to
 * pixel, so the 8-bit levels mix in the proportion the float value lies
 * between them and the eye (and any average) sees the value itself.
 *
 * The threshold is the R2 sequence (Martin Roberts, 2018: x and y times the
 * inverses of the plastic number and its square), an ordered dither, not
 * error diffusion (Floyd–Steinberg):
 * - Each pixel is worked alone from its own position, so the GPU shader can
 *   use the same one line, tiles of a huge document meet without seams, and
 *   the same picture always gives the same bytes. Error diffusion runs pixel
 *   after pixel, so it can't be split, and it draws "worms" in a slow ramp.
 * - Its pattern is low-discrepancy, near blue noise: any run of pixels
 *   averages to the true value, with no grid, at a fraction of a level's
 *   noise, which 8 bits can't show. A blue-noise texture would need a table
 *   made ahead and shipped; at one level's amplitude the two look the same.
 * - The same threshold goes to R, G and B, so the noise has no color (no
 *   speckles in a gray sky), and to alpha, so soft edges don't band either.
 */

/*
 * The sequence in whole numbers of 2⁻³²: 0.5 + x·(1 / plastic) + y·(1 /
 * plastic²), wrapping as 32-bit integers do, so the GPU's shader (u32
 * arithmetic, `gpu/readout.ts`) works out the very same threshold at any
 * pixel of a picture of any size, and a part or a tile worked out alone
 * gets the bytes it has in the whole.
 */

/** 0.5, where Roberts starts the sequence, in 2⁻³². */
export const DITHER_START = 2 ** 31;
/** 1 / plastic number, the step across, in 2⁻³². */
export const DITHER_ACROSS = Math.round(0.7548776662466927 * 2 ** 32);
/** 1 / plastic number², the step down, in 2⁻³². */
export const DITHER_DOWN = Math.round(0.5698402909980532 * 2 ** 32);

/** The threshold at pixel (x, y): 0–1, a whole number of 2⁻²⁴ (a 32-bit float holds it exactly). */
export function ditherThreshold(x: number, y: number): number {
  const at =
    (DITHER_START + Math.imul(x, DITHER_ACROSS) + Math.imul(y, DITHER_DOWN)) >>>
    0;
  return (at >>> 8) / 2 ** 24;
}

/**
 * A sample's 8-bit level at threshold `t`: 0 below 0 (and NaN), 255 from 1
 * on, else floor(v·255 + t) with each step rounded to a 32-bit float as the
 * GPU works it out, so both give the same byte.
 */
export function ditherLevel(v: number, t: number): number {
  // Below 1, v·255 + t stays below 256 (t < 1), so the floor is a byte.
  return v > 0 ? (v < 1 ? Math.fround(Math.fround(v * 255) + t) | 0 : 255) : 0;
}

/**
 * The picture as straight RGBA bytes, dithered; the same picture gives the
 * same bytes. `origin` is where the picture sits in a larger one it is a
 * part of (a tile, a part read alone): the part gets the bytes it has there.
 */
export function dither8(
  picture: FloatPicture,
  origin: { x: number; y: number } = { x: 0, y: 0 },
): Uint8ClampedArray {
  const { data, width, height } = picture;
  const out = new Uint8ClampedArray(width * height * 4);
  // Written as plain bytes: the values are whole and in range already.
  const bytes = new Uint8Array(out.buffer);
  for (let y = 0; y < height; y++) {
    const end = (y + 1) * width * 4;
    // `ditherThreshold`, stepped across the row.
    let at =
      (DITHER_START +
        Math.imul(origin.x, DITHER_ACROSS) +
        Math.imul(origin.y + y, DITHER_DOWN)) >>>
      0;
    for (let i = y * width * 4; i < end; i += 4) {
      const t = (at >>> 8) / 2 ** 24;
      at = (at + DITHER_ACROSS) >>> 0;
      bytes[i] = ditherLevel(data[i], t);
      bytes[i + 1] = ditherLevel(data[i + 1], t);
      bytes[i + 2] = ditherLevel(data[i + 2], t);
      bytes[i + 3] = ditherLevel(data[i + 3], t);
    }
  }
  return out;
}
