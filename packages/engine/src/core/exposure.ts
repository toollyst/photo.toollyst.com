/*
 * Lightroom's Match Total Exposures: how bright a picture is, as one number
 * to compare photos by, and the Adjust layer's exposure that brings a
 * photo's brightness to another's. Brightness is measured on what shows (a
 * small copy of the rendered picture, so the preview and the full size say
 * the same) in light as it is: the geometric mean of linear luminance, in
 * stops, as a light meter's average reads a scene. Pure.
 */

import { LINEAR_OF_BYTE, luminanceOf } from './color-space';

/** The darkest a pixel counts as, so pure black does not outweigh the rest. */
const FLOOR = 2 ** -12;

/**
 * How bright RGBA pixels are: log₂ of the mean light of their linear
 * luminance (geometric mean), clear pixels left out and see-through ones
 * counted by their alpha. Null when nothing shows.
 */
export function lightKey(pixels: Uint8ClampedArray): number | null {
  let sum = 0;
  let weight = 0;
  const rgb = [0, 0, 0];
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;
    if (!alpha) continue;
    rgb[0] = LINEAR_OF_BYTE[pixels[i]];
    rgb[1] = LINEAR_OF_BYTE[pixels[i + 1]];
    rgb[2] = LINEAR_OF_BYTE[pixels[i + 2]];
    sum += Math.log2(Math.max(FLOOR, luminanceOf(rgb))) * alpha;
    weight += alpha;
  }
  return weight ? sum / weight : null;
}

/**
 * Stops of light one unit of the Adjust layer's exposure gives about: it
 * doubles the encoded values every 50, about 2.2 stops of light.
 */
export const STOPS_PER_EXPOSURE = 2.2 / 50;

/** Adjust's exposure range. */
export const EXPOSURE_RANGE = [-100, 100] as const;

/** Close enough: a twentieth of a stop. */
export const MATCHED_STOPS = 0.05;

/** One exposure tried, and how bright the picture came out (`lightKey`). */
export type ExposureTry = { exposure: number; light: number };

/**
 * The exposure to try next to bring the picture to `target` light: from the
 * last two tries' slope (clipping and the layers after Adjust bend it),
 * from the usual slope with one. Whole units, in Adjust's range.
 */
export function nextExposure(
  tries: readonly ExposureTry[],
  target: number,
): number {
  const last = tries.at(-1);
  if (!last) return 0;
  const before = tries.at(-2);
  let slope = STOPS_PER_EXPOSURE;
  if (before && before.exposure !== last.exposure) {
    const measured =
      (last.light - before.light) / (last.exposure - before.exposure);
    // A flat or backward slope (all clipped) says nothing: keep the usual.
    if (measured > STOPS_PER_EXPOSURE / 8) slope = measured;
  }
  const next = last.exposure + (target - last.light) / slope;
  const [low, high] = EXPOSURE_RANGE;
  return Math.round(Math.min(high, Math.max(low, next)));
}
