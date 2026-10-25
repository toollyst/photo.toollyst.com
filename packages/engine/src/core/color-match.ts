/*
 * Matching a photo's colors to a reference photo (Photoshop's Match Color):
 * the statistical color transfer of Reinhard et al. (2001), in Oklab. Each
 * channel's mean and spread of this photo are moved to the reference's:
 * L (lightness) by `light`, a and b (green–red, blue–yellow) by `color`.
 * Oklab keeps hue steady while chroma and lightness change, so a shift
 * toward a warmer reference doesn't turn blues purple as Lab can.
 *
 * Near-white and near-black pixels (a white product background, deep
 * shadows) can be left out: they then neither count in either photo's
 * numbers nor change, so a white background stays white instead of
 * taking the reference's tint. Pure functions over RGBA bytes, or over
 * the GPU engine's floats in levels (0–255, unrounded, free to go past
 * either end), which are moved unclipped.
 */

import {
  byteOfLinear,
  LINEAR_OF_BYTE,
  linearOfOklab,
  oklabOf,
  toLinearSigned,
  toSrgbSigned,
} from './color-space';

/** RGBA, row by row: bytes, or floats in levels (0–255) that may pass either end. */
export type Levels = Uint8ClampedArray | Uint8Array | Float32Array;

/** A level's light: a byte's from the table, a float's worked out (past 0–255 too). */
export const lightOfLevels = (data: Levels): ((level: number) => number) =>
  data instanceof Float32Array
    ? (level) => toLinearSigned(level / 255)
    : (level) => LINEAR_OF_BYTE[level];

/** Light as a level of `data`'s kind: a byte rounded and clipped, a float neither. */
export const levelsOfLight = (data: Levels): ((light: number) => number) =>
  data instanceof Float32Array
    ? (light) => toSrgbSigned(light) * 255
    : byteOfLinear;

/** A photo's colors in numbers: per Oklab channel (L, a, b), mean and spread. */
export type ColorStats = {
  mean: [number, number, number];
  deviation: [number, number, number];
};

const smoothstep = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * How much an Oklab color counts as white or black, 0–1: white is very
 * light with almost no color (a bright yellow is not white), black is
 * very dark whatever its color. Soft, so nothing bands.
 */
export function extremeness(L: number, a: number, b: number): number {
  const chroma = Math.hypot(a, b);
  const white =
    smoothstep(0.9, 0.97, L) * (1 - smoothstep(0.025, 0.07, chroma));
  const black = 1 - smoothstep(0.16, 0.26, L);
  return Math.max(white, black);
}

/**
 * The colors of a picture's visible pixels; with `ignoreExtremes`, whites
 * and blacks count less (see `extremeness`), and each pixel by its
 * `weights` when given. Null when nothing counts.
 */
export function colorStats(
  pixels: { width: number; height: number; data: Levels },
  ignoreExtremes: boolean,
  weights?: ArrayLike<number>,
): ColorStats | null {
  const { data } = pixels;
  const light = lightOfLevels(data);
  const lab = [0, 0, 0];
  const sum = [0, 0, 0];
  const squares = [0, 0, 0];
  let weight = 0;
  for (let i = 0; i < data.length; i += 4) {
    // Half shown or more, as a byte rounds it.
    if (data[i + 3] < 127.5) continue;
    oklabOf(light(data[i]), light(data[i + 1]), light(data[i + 2]), lab);
    const w =
      (ignoreExtremes ? 1 - extremeness(lab[0], lab[1], lab[2]) : 1) *
      (weights ? weights[i / 4] : 1);
    if (w <= 0) continue;
    for (let c = 0; c < 3; c++) {
      sum[c] += w * lab[c];
      squares[c] += w * lab[c] * lab[c];
    }
    weight += w;
  }
  // A few stray pixels say nothing of a photo's colors.
  if (weight < 16) return null;
  const mean = sum.map((s) => s / weight) as ColorStats['mean'];
  const deviation = squares.map((s, c) =>
    Math.sqrt(Math.max(0, s / weight - mean[c] * mean[c])),
  ) as ColorStats['deviation'];
  return { mean, deviation };
}

/**
 * How far a channel's spread may be stretched or squeezed: a near-grey
 * photo matched to a colorful one would otherwise get its noise blown up
 * into blotches.
 */
const MOST_STRETCH = 2;
/** Spreads below this are flat: they are not stretched at all. */
const FLAT = 0.002;

export const stretchOf = (own: number, reference: number) =>
  own < FLAT || reference < FLAT
    ? 1
    : Math.min(MOST_STRETCH, Math.max(1 / MOST_STRETCH, reference / own));

export type MatchOptions = {
  /** How much lightness follows the reference, 0–1. */
  light: number;
  /** How much color follows the reference, 0–1. */
  color: number;
  /** Leaves whites and blacks as they are (see `extremeness`). */
  ignoreExtremes: boolean;
};

/**
 * Moves RGBA pixels' colors, in place, from the numbers of their photo
 * (`own`) to the reference's: bytes rounded and clipped, floats (levels)
 * neither.
 */
export function matchColors(
  data: Levels,
  own: ColorStats,
  reference: ColorStats,
  { light, color, ignoreExtremes }: MatchOptions,
) {
  const amount = [light, color, color];
  const stretch = [0, 1, 2].map((c) =>
    stretchOf(own.deviation[c], reference.deviation[c]),
  );
  const lightOf = lightOfLevels(data);
  const level = levelsOfLight(data);
  const lab = [0, 0, 0];
  const rgb = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    oklabOf(lightOf(data[i]), lightOf(data[i + 1]), lightOf(data[i + 2]), lab);
    const keep = ignoreExtremes ? 1 - extremeness(lab[0], lab[1], lab[2]) : 1;
    if (keep <= 0) continue;
    for (let c = 0; c < 3; c++) {
      const matched = (lab[c] - own.mean[c]) * stretch[c] + reference.mean[c];
      lab[c] += (matched - lab[c]) * amount[c] * keep;
    }
    linearOfOklab(lab[0], lab[1], lab[2], rgb);
    data[i] = level(rgb[0]);
    data[i + 1] = level(rgb[1]);
    data[i + 2] = level(rgb[2]);
  }
}
