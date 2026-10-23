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

/** 1 / plastic number and its square: the R2 sequence's steps across and down. */
const ACROSS = 0.7548776662466927;
const DOWN = 0.5698402909980532;

/** The picture as straight RGBA bytes, dithered; the same picture gives the same bytes. */
export function dither8(picture: FloatPicture): Uint8ClampedArray {
  const { data, width, height } = picture;
  const out = new Uint8ClampedArray(width * height * 4);
  // Written as plain bytes: the values are whole and in range already.
  const bytes = new Uint8Array(out.buffer);
  const level = (v: number, t: number) =>
    // Below 0 (and NaN) is 0, 1 and above is 255; between, floor(v·255 + t).
    v > 0 ? (v < 1 ? (v * 255 + t) | 0 : 255) : 0;
  for (let y = 0; y < height; y++) {
    // 0.5 starts the sequence where Roberts does; the step is added row by row.
    let t = (0.5 + y * DOWN) % 1;
    const end = (y + 1) * width * 4;
    for (let i = y * width * 4; i < end; i += 4) {
      bytes[i] = level(data[i], t);
      bytes[i + 1] = level(data[i + 1], t);
      bytes[i + 2] = level(data[i + 2], t);
      bytes[i + 3] = level(data[i + 3], t);
      t += ACROSS;
      if (t >= 1) t -= 1;
    }
  }
  return out;
}
