/*
 * White balance from a part of the picture that should be grey or white
 * (the eyedropper of Photoshop's Levels and Lightroom's White Balance).
 *
 * The part's white (its lightest pixels), in linear light, is taken as
 * the color the light gave to white. Bradford chromatic adaptation then moves that white
 * to D65 white, the white of sRGB: XYZ → cone responses → each cone scaled
 * by (D65 / that white) → back. The part comes out exactly neutral at its
 * own luminance, so the photo keeps its brightness. Scaling in cone space
 * rather than R, G and B models how eyes adapt to a light, so the other
 * colors (skin, sky, a product's own color) keep their hue better than
 * with per-channel gains, which push saturated colors off when the cast is
 * strong. Pure functions over RGBA bytes.
 */

import { pixelRect } from '../place/geometry';
import type { Rect } from '../types';
import {
  BRADFORD,
  BRADFORD_INVERSE,
  byteOfLinear,
  diagonal,
  IDENTITY,
  LINEAR_OF_BYTE,
  luminanceOf,
  type Mat3,
  multiply,
  RGB_OF_XYZ,
  type Rgb,
  transform,
  XYZ_OF_RGB,
} from './color-space';
import type { Pixels } from './palette';

/** A byte this high on every channel is blown out: it says nothing of the light. */
export const BLOWN = 250;
/** The share of a part's pixels, the lightest, read as its white. */
const LIGHTEST = 0.1;

/**
 * The lightness (R + G + B bytes, 0–765) the lightest tenth of `count`
 * pixels starts at, from their counts by lightness (766 of them).
 */
export function lightestFrom(histogram: ArrayLike<number>, count: number) {
  let from = 765;
  for (let seen = histogram[from]; seen < count * LIGHTEST; ) {
    seen += histogram[--from];
  }
  return from;
}

/**
 * The mean color, in linear light, of pixels counted by byte per channel
 * (`red`, `green`, `blue`: 256 counts each, over `kept` pixels).
 */
export function meanOfCounts(
  red: ArrayLike<number>,
  green: ArrayLike<number>,
  blue: ArrayLike<number>,
  kept: number,
): Rgb {
  const sum: Rgb = [0, 0, 0];
  for (let v = 0; v < 256; v++) {
    sum[0] += red[v] * LINEAR_OF_BYTE[v];
    sum[1] += green[v] * LINEAR_OF_BYTE[v];
    sum[2] += blue[v] * LINEAR_OF_BYTE[v];
  }
  return [sum[0] / kept, sum[1] / kept, sum[2] / kept];
}

/**
 * The color of the white in `area` (0–1 of the picture), in linear light:
 * the average of its lightest tenth, see-through and blown-out pixels left
 * out. On something evenly white or grey that is its color; a loose frame
 * (or the whole photo) reads its white background, wall or shirt rather
 * than averaging in everything else. Lightness is R + G + B, which favors
 * no channel, so noise doesn't tint the reading. Null when nothing is left,
 * e.g. the part is pure white already.
 */
export function areaColor(pixels: Pixels, area: Rect): Rgb | null {
  const { width, height, data } = pixels;
  const box = pixelRect(area, { width, height });
  const right = Math.min(width, box.x + box.width);
  const bottom = Math.min(height, box.y + box.height);
  const read = (each: (i: number, lightness: number) => void) => {
    for (let y = box.y; y < bottom; y++) {
      for (let x = box.x; x < right; x++) {
        const i = (y * width + x) * 4;
        if (data[i + 3] < 128) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        if (r >= BLOWN && g >= BLOWN && b >= BLOWN) continue;
        each(i, r + g + b);
      }
    }
  };
  const histogram = new Uint32Array(766);
  let count = 0;
  read((_, lightness) => {
    histogram[lightness]++;
    count++;
  });
  if (!count) return null;
  const from = lightestFrom(histogram, count);
  const counts = [0, 1, 2].map(() => new Uint32Array(256));
  let kept = 0;
  read((i, lightness) => {
    if (lightness < from) return;
    counts[0][data[i]]++;
    counts[1][data[i + 1]]++;
    counts[2][data[i + 2]]++;
    kept++;
  });
  return meanOfCounts(counts[0], counts[1], counts[2], kept);
}

/** Darker than this (luminance), a part is mostly noise: left as it is. */
const DARKEST = 0.002;
/** The most a cone response is scaled, so a near-black channel can't explode. */
const MOST_GAIN = 4;

/**
 * The matrix (on linear sRGB) that turns `white`, a linear color, into a
 * neutral grey of the same luminance by Bradford adaptation; identity when
 * `white` is too dark to tell.
 */
export function whiteBalanceMatrix(white: Rgb): Mat3 {
  const y = luminanceOf(white);
  if (!(y > DARKEST)) return IDENTITY;
  const from = transform(BRADFORD, transform(XYZ_OF_RGB, white));
  // sRGB's own white, at the part's luminance: R = G = B.
  const to = transform(BRADFORD, transform(XYZ_OF_RGB, [y, y, y]));
  if (from.some((cone) => !(cone > 0))) return IDENTITY;
  const gains = to.map((cone, i) =>
    Math.min(MOST_GAIN, Math.max(1 / MOST_GAIN, cone / from[i])),
  );
  return multiply(
    RGB_OF_XYZ,
    multiply(
      BRADFORD_INVERSE,
      multiply(diagonal(gains), multiply(BRADFORD, XYZ_OF_RGB)),
    ),
  );
}

/** Applies a matrix on linear sRGB to RGBA bytes, in place. */
function applyLinearMatrix(data: Uint8ClampedArray, m: Mat3) {
  for (let i = 0; i < data.length; i += 4) {
    const r = LINEAR_OF_BYTE[data[i]];
    const g = LINEAR_OF_BYTE[data[i + 1]];
    const b = LINEAR_OF_BYTE[data[i + 2]];
    data[i] = byteOfLinear(m[0] * r + m[1] * g + m[2] * b);
    data[i + 1] = byteOfLinear(m[3] * r + m[4] * g + m[5] * b);
    data[i + 2] = byteOfLinear(m[6] * r + m[7] * g + m[8] * b);
  }
}

/**
 * Makes the white of the part of the picture in `area` neutral, in place:
 * it turns grey (or white) at its own brightness, and the rest of the
 * picture moves with it. Reads the part from `sample` (by default the
 * pixels themselves), e.g. a smaller copy.
 */
export function whiteBalance(
  pixels: Pixels & { data: Uint8ClampedArray },
  area: Rect,
  sample: Pixels = pixels,
) {
  const white = areaColor(sample, area);
  if (white) applyLinearMatrix(pixels.data, whiteBalanceMatrix(white));
}
