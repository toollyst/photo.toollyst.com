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

/** What is believed of a light: at the most so many times as strong as another, and one of its colors so many times as strong to the rest. */
type Believed = { light: number; tint: number };
/** Of a photo's sky, which may be day or night. */
const OF_SKIES: Believed = { light: 6, tint: 3 };

/** How bright linear light is seen. */
const seenLight = ([r, g, b]: readonly number[]) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;

const heldTo = (value: number, most: number) =>
  Math.min(most, Math.max(1 / most, value));

/**
 * How much stronger each of red, green and blue shines on a scene lit by
 * the linear light `to` than on it lit by `from`. As far as `light` (how
 * bright) and `color` (of what color) say, 0–1 each; a white thing turns as
 * bright with one as with the other.
 */
export function lightGains(
  from: readonly number[],
  to: readonly number[],
  { light, color }: Pick<MatchOptions, 'light' | 'color'>,
  most: Believed,
): [number, number, number] {
  const [own, other] = [from, to].map((rgb) =>
    rgb.map((v) => Math.max(1e-3, v)),
  );
  const [before, after] = [seenLight(own), seenLight(other)];
  const strength = heldTo(after / before, most.light) ** light;
  const tint = other.map(
    (v, c) => heldTo(v / after / (own[c] / before), most.tint) ** color,
  );
  const white = seenLight(tint);
  return tint.map((v) => (strength * v) / white) as [number, number, number];
}

/** `lightGains` between what has `own`'s colors and what has `reference`'s: a photo's old sky and its new one. */
export function relightGains(
  own: ColorStats,
  reference: ColorStats,
  amounts: Pick<MatchOptions, 'light' | 'color'>,
): [number, number, number] {
  const [from, to] = [own, reference].map(({ mean }) => {
    const rgb = [0, 0, 0];
    linearOfOklab(mean[0], mean[1], mean[2], rgb);
    return rgb;
  });
  return lightGains(from, to, amounts, OF_SKIES);
}

/** The more, the more the light a scene is in is told by the brightest things in it: 1 is their mean. */
const SHADES = 6;

/**
 * The light a picture seems to be in, linear red, green and blue: the mean
 * of its pixels with the bright ones counting for most (Shades of Gray,
 * Finlayson and Trezzi), so a dark thing is not taken for a dark place.
 * `cover`: how much each pixel counts, over its own alpha. Null when
 * hardly anything does.
 */
export function lightIn(
  { width, height, data }: { width: number; height: number; data: Levels },
  cover?: ArrayLike<number>,
): [number, number, number] | null {
  const linear = lightOfLevels(data);
  const sums = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < width * height; i++) {
    const weight = (data[i * 4 + 3] / 255) * (cover ? cover[i] : 1);
    if (weight <= 0) continue;
    count += weight;
    for (let c = 0; c < 3; c++) {
      sums[c] += weight * Math.max(0, linear(data[i * 4 + c])) ** SHADES;
    }
  }
  if (count < 8) return null;
  return sums.map((sum) => (sum / count) ** (1 / SHADES)) as [
    number,
    number,
    number,
  ];
}

/**
 * Light `gain` times as strong. Stronger, it nears white and never passes
 * it, so what is bright keeps its shapes; weaker, white is dimmed as well.
 */
export const lit = (light: number, gain: number) =>
  gain > 1 && light > 0
    ? (gain * light) / (1 + (gain - 1) * light)
    : gain * light;

/** Lights RGBA pixels so (`lightGains`), in place: bytes rounded and clipped, floats (levels) neither. */
export function relight(data: Levels, gains: readonly number[]) {
  const linear = lightOfLevels(data);
  const level = levelsOfLight(data);
  const turned = gains.map(
    (gain) => (v: number) => level(lit(linear(v), gain)),
  );
  if (data instanceof Float32Array) {
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c++) data[i + c] = turned[c](data[i + c]);
    }
    return;
  }
  // Every byte there is, worked out once.
  const [red, green, blue] = turned.map((turn) =>
    Uint8ClampedArray.from({ length: 256 }, (_, v) => turn(v)),
  );
  for (let i = 0; i < data.length; i += 4) {
    data[i] = red[data[i]];
    data[i + 1] = green[data[i + 1]];
    data[i + 2] = blue[data[i + 2]];
  }
}
