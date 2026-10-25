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

/*
 * The level is worked out in whole numbers, not floats (RT-146): the
 * sample times 255 in 2⁻¹² of a level, rounded, plus the threshold's top
 * 12 bits, then the whole part. A float sum b + t rounds up to b + 1 when
 * t is within a float step of 1, so an exact level (an 8-bit pixel nobody
 * edited) became the one above at a few pixels in a million; whole
 * numbers can't, and an exact level stays itself at every threshold, as
 * Photoshop leaves an unedited 8-bit pixel. The sample's product is taken
 * from its float's bits (its 24-bit mantissa times 255, shifted by its
 * exponent), so the GPU's shader (u32 arithmetic, `gpu/readout.ts`) gets
 * the very same byte without depending on how it rounds or fuses float
 * steps. 2⁻¹² of a level: a sample within 7 float steps of a level (a
 * texture's own reading of b / 255) is that level, and the dither still
 * mixes the levels around any value to within 1/8192 of a level.
 */

/** The fraction of a level the level is worked out in: 2⁻¹². */
export const DITHER_BITS = 12;

/** The threshold at pixel (x, y): 0–1, a whole number of 2⁻¹² (`DITHER_BITS`). */
export function ditherThreshold(x: number, y: number): number {
  const at =
    (DITHER_START + Math.imul(x, DITHER_ACROSS) + Math.imul(y, DITHER_DOWN)) >>>
    0;
  return (at >>> (32 - DITHER_BITS)) / 2 ** DITHER_BITS;
}

/**
 * A sample's 8-bit level from its float's bits (`bits`, as a Uint32Array
 * over the floats holds them) at threshold `step` (0 to 2¹² − 1): 0 at 0,
 * below it and NaN, 255 from 1 on, else the whole part of v·255 rounded
 * to 2⁻¹² plus the threshold.
 */
export function ditherLevelOfBits(bits: number, step: number): number {
  // 0 and below (the sign bit set), and NaN: 0. From 1.0 (0x3f800000) on: 255.
  if (bits === 0 || bits > 0x7f800000) return 0;
  if (bits >= 0x3f800000) return 255;
  // v·255·2¹² = mantissa·255 / 2^shift; mantissa·255 < 2³².
  const product = ((bits & 0x7fffff) | 0x800000) * 255;
  const shift = 150 - DITHER_BITS - (bits >>> 23);
  // Rounded half up: the bit below the whole part, added to it.
  const half = shift <= 32 ? product >>> (shift - 1) : 0;
  return ((half >>> 1) + (half & 1) + step) >>> DITHER_BITS;
}

const floatOf = new Float32Array(1);
const bitsOf = new Uint32Array(floatOf.buffer);

/**
 * A sample's 8-bit level at threshold `t` (0–1, as `ditherThreshold`
 * gives it): `ditherLevelOfBits` of `v` as a 32-bit float.
 */
export function ditherLevel(v: number, t: number): number {
  floatOf[0] = v;
  return ditherLevelOfBits(bitsOf[0], Math.floor(t * 2 ** DITHER_BITS));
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
  const bits = new Uint32Array(data.buffer, data.byteOffset, data.length);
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
      const step = at >>> (32 - DITHER_BITS);
      at = (at + DITHER_ACROSS) >>> 0;
      bytes[i] = ditherLevelOfBits(bits[i], step);
      bytes[i + 1] = ditherLevelOfBits(bits[i + 1], step);
      bytes[i + 2] = ditherLevelOfBits(bits[i + 2], step);
      bytes[i + 3] = ditherLevelOfBits(bits[i + 3], step);
    }
  }
  return out;
}
