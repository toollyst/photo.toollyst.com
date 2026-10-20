/*
 * Lightroom's Auto (and Camera Raw's): white balance and tone set from what
 * a photo shows, as slider values a person can change. Measured on a small
 * copy of the picture as the photo's own settings show it without what Auto
 * sets, so the preview and the full size say the same and Auto twice is
 * Auto once. White balance makes the photo's near-gray pixels gray through
 * Adjust's temperature and tint; tone takes the shares of dark and bright,
 * the ends, the spread and how colorful it is to Tone's highlights,
 * shadows, whites and blacks, Adjust's contrast, vibrance and saturation.
 * Exposure is the light meter's (`lightKey` to `AUTO_LIGHT`), found by
 * rendering (as Match Total Exposures). Pure.
 */

import { LINEAR_OF_BYTE, oklabOf } from './color-space';
import { lightKey } from './exposure';

/** What Auto reads from a picture. */
export type PictureStats = {
  /** `lightKey`: stops of mean light. */
  light: number;
  /** The darkest and brightest 0.1% (luma, 0–1). */
  low: number;
  high: number;
  /** Shares of the picture darker than 10% and brighter than 90%. */
  dark: number;
  bright: number;
  /** How spread its brightness is: the standard deviation of luma, 0–0.5. */
  spread: number;
  /** How colorful it is: mean Oklab chroma. */
  chroma: number;
  /** Its near-gray pixels' mean color, 0–255 each. */
  gray: [number, number, number];
};

/** The light Auto brings a photo to: middle gray, a little under. */
export const AUTO_LIGHT = Math.log2(0.16);

const luma = (r: number, g: number, b: number) =>
  (0.299 * r + 0.587 * g + 0.114 * b) / 255;

/** The value at share `at` (0–1) of a 256-bin histogram of `total`. */
function percentile(bins: Float64Array, total: number, at: number) {
  let seen = 0;
  for (let v = 0; v < 256; v++) {
    seen += bins[v];
    if (seen >= total * at) return v / 255;
  }
  return 1;
}

/** What Auto reads from RGBA pixels; null when nothing shows. */
export function pictureStats(pixels: Uint8ClampedArray): PictureStats | null {
  const light = lightKey(pixels);
  if (light === null) return null;
  const bins = new Float64Array(256);
  const lab = [0, 0, 0];
  let total = 0;
  let sum = 0;
  let squares = 0;
  let chroma = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;
    if (!alpha) continue;
    const y = luma(pixels[i], pixels[i + 1], pixels[i + 2]);
    bins[Math.round(y * 255)] += alpha;
    total += alpha;
    sum += y * alpha;
    squares += y * y * alpha;
    oklabOf(
      LINEAR_OF_BYTE[pixels[i]],
      LINEAR_OF_BYTE[pixels[i + 1]],
      LINEAR_OF_BYTE[pixels[i + 2]],
      lab,
    );
    chroma += Math.hypot(lab[1], lab[2]) * alpha;
  }
  const mean = sum / total;
  let dark = 0;
  let bright = 0;
  for (let v = 0; v < 256; v++) {
    if (v < 26) dark += bins[v];
    if (v > 229) bright += bins[v];
  }
  return {
    light,
    low: percentile(bins, total, 0.001),
    high: percentile(bins, total, 0.999),
    dark: dark / total,
    bright: bright / total,
    spread: Math.sqrt(Math.max(0, squares / total - mean * mean)),
    chroma: chroma / total,
    gray: grayOf(pixels),
  };
}

/**
 * The near-gray pixels' mean color: mid-tone pixels (not clipped, not
 * black), each counted less the further from gray it is once the cast
 * found so far is taken out, twice over, so a colorful subject does not
 * read as a cast.
 */
function grayOf(pixels: Uint8ClampedArray): [number, number, number] {
  let cast = [0, 0, 0];
  let mean: [number, number, number] = [128, 128, 128];
  for (let pass = 0; pass < 3; pass++) {
    const sum = [0, 0, 0];
    let weight = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const alpha = pixels[i + 3] / 255;
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];
      const y = luma(r, g, b);
      if (!alpha || y < 0.08 || Math.max(r, g, b) > 250) continue;
      const spread =
        Math.max(r - cast[0], g - cast[1], b - cast[2]) -
        Math.min(r - cast[0], g - cast[1], b - cast[2]);
      const w = alpha / (1 + (spread / 12) ** 2);
      sum[0] += r * w;
      sum[1] += g * w;
      sum[2] += b * w;
      weight += w;
    }
    if (!weight) break;
    mean = [sum[0] / weight, sum[1] / weight, sum[2] / weight];
    const gray = (mean[0] + mean[1] + mean[2]) / 3;
    cast = [mean[0] - gray, mean[1] - gray, mean[2] - gray];
  }
  return mean;
}

const clamp = (value: number, min: number, max: number) =>
  Math.round(Math.min(max, Math.max(min, value)));

/**
 * Adjust's temperature and tint that make the near-gray pixels gray: they
 * move red and blue apart by 0.4 a unit each, and green by 0.4, in 0–255.
 * Only a cast past the noise is taken.
 */
export function autoWhiteBalance(stats: PictureStats): {
  temperature: number;
  tint: number;
} {
  const [r, g, b] = stats.gray;
  const temperature = (b - r) / 0.8;
  const tint = (g - (r + b) / 2) / 0.4;
  return {
    temperature: Math.abs(temperature) < 2 ? 0 : clamp(temperature, -100, 100),
    tint: Math.abs(tint) < 2 ? 0 : clamp(tint, -100, 100),
  };
}

/** What Auto sets for tone and color, but exposure. */
export type AutoTone = {
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  contrast: number;
  vibrance: number;
  saturation: number;
};

/**
 * Tone from a picture already at its Auto exposure: bright areas brought
 * down and dark ones lifted by how much of the picture they are, the ends
 * stretched to near white and black (Tone's whites and blacks move a
 * brightness l by 0.3·l³ and 0.3·(1 − l)³ at 100), a flat picture given
 * contrast, a dull one vibrance.
 */
export function autoTone(stats: PictureStats): AutoTone {
  const high = Math.max(stats.high, 0.05);
  const low = Math.min(stats.low, 0.95);
  const whites = ((0.98 - high) / (0.3 * high ** 3)) * 100;
  const blacks = ((0.02 - low) / (0.3 * (1 - low) ** 3)) * 100;
  const vibrance = clamp((0.07 - stats.chroma) * 500, 0, 35);
  return {
    highlights: 0 - clamp(stats.bright * 300, 0, 70),
    shadows: clamp(stats.dark * 250, 0, 60),
    whites: clamp(whites, -40, 60),
    blacks: clamp(blacks, -60, 20),
    contrast: clamp((0.2 - stats.spread) * 150, -20, 30),
    vibrance,
    saturation: clamp(vibrance / 5, 0, 8),
  };
}
