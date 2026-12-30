// The color sampler and the histogram's numbers (Photoshop's Info and
// Histogram panels, Lightroom's clipping): pure functions over RGBA bytes
// read at the picture's own size, and over its levels counted as the
// person's histogram counts them (the engine's `countLevels`).

import {
  type ColorSettings,
  cmykOf,
  fromSkin,
  hsbOf,
  type LevelCounts,
  labOf,
  meanColor,
} from '@photo/engine';

import type { Pixels } from './pixels';

const hex = (value: number) => Math.round(value).toString(16).padStart(2, '0');
const one = (value: number) => Math.round(value * 10) / 10;
/** Rounded, never -0. */
const whole = (value: number) => Math.round(value) || 0;

/** A color as the Info panel says it: hex, RGB, HSB and Lab (D50). */
export type ColorReading = {
  hex: string;
  rgb: [number, number, number];
  hsb: [number, number, number];
  lab: [number, number, number];
  /** The ink, in %, by the photo's color settings. */
  cmyk?: [number, number, number, number];
  /** How far its hue is from the line all skin is near, in degrees, when it is anywhere near: more red below 0, more yellow above. */
  skin?: number;
  /** How opaque, 0–1, when not wholly. */
  alpha?: number;
};

/** Further from skin than this, in degrees, a color is something else. */
const SKIN_LIKE = 45;

function skinOf(r: number, g: number, b: number): { skin?: number } {
  const far = fromSkin(r, g, b);
  return far !== null && Math.abs(far) <= SKIN_LIKE ? { skin: whole(far) } : {};
}

/**
 * The average color of every pixel read (a sampler's square), see-through
 * pixels counting by how much they show, and its ink when `color` settings
 * are given. Null when nothing shows.
 */
export function averageColor(
  pixels: Pixels,
  color?: ColorSettings,
): ColorReading | null {
  const mean = meanColor(pixels.data);
  if (!mean) return null;
  const { rgb: seen, alpha } = mean;
  const [r, g, b] = seen;
  const rgb = [r, g, b].map(whole) as [number, number, number];
  const ink = color ? cmykOf(color, r, g, b) : null;
  return {
    hex: `#${rgb.map(hex).join('')}`,
    rgb,
    hsb: hsbOf(r, g, b).map(whole) as [number, number, number],
    lab: labOf(r, g, b).map(whole) as [number, number, number],
    ...skinOf(r, g, b),
    ...(ink ? { cmyk: ink as [number, number, number, number] } : {}),
    ...(alpha < 0.995 ? { alpha: Math.round(alpha * 100) / 100 } : {}),
  };
}

/** A channel's numbers, 0–255 as Photoshop's Histogram panel gives them. */
export type ChannelNumbers = { mean: number; median: number; stdDev: number };

/** What the histogram of the pixels read says. */
export type Histogram = {
  /** Pixels counted: those that show. */
  pixels: number;
  /** Photoshop's luminosity: 0.3 red + 0.59 green + 0.11 blue. */
  luminosity: ChannelNumbers;
  red: ChannelNumbers;
  green: ChannelNumbers;
  blue: ChannelNumbers;
  /** Its mean color's hue from the line all skin is near, as a sample's is. */
  skin?: number;
  /** Percent of pixels with a channel at 0 (shadows) or 255 (highlights): lost detail. */
  clipped: { shadows: number; highlights: number };
  /** Luminosity in 16 bins from black to white, percent of the pixels in each. */
  bins: number[];
  /** Percent of the pixels read that don't show at all, when any. */
  clear?: number;
};

const BINS = 16;

function numbersOf(counts: Uint32Array, total: number): ChannelNumbers {
  let sum = 0;
  let squares = 0;
  let median = -1;
  let seen = 0;
  for (let v = 0; v < 256; v++) {
    const n = counts[v];
    sum += v * n;
    squares += v * v * n;
    seen += n;
    if (median < 0 && seen * 2 >= total) median = v;
  }
  const mean = sum / total;
  return {
    mean: one(mean),
    median: Math.max(0, median),
    stdDev: one(Math.sqrt(Math.max(0, squares / total - mean * mean))),
  };
}

/** The histogram's numbers from its counts (`countLevels`). Null when nothing shows. */
export function histogramOf(counts: LevelCounts): Histogram | null {
  const { luma, red, green, blue, shown, read, shadows, highlights } = counts;
  if (!shown) return null;
  const bins = Array.from({ length: BINS }, (_, bin) => {
    let n = 0;
    for (let v = bin * (256 / BINS); v < (bin + 1) * (256 / BINS); v++) {
      n += luma[v];
    }
    return one((n / shown) * 100);
  });
  const means = [red, green, blue].map((each) => numbersOf(each, shown));
  return {
    pixels: shown,
    luminosity: numbersOf(luma, shown),
    red: means[0],
    green: means[1],
    blue: means[2],
    ...skinOf(means[0].mean, means[1].mean, means[2].mean),
    clipped: {
      shadows: one((shadows / shown) * 100),
      highlights: one((highlights / shown) * 100),
    },
    bins,
    ...(shown < read ? { clear: one(((read - shown) / read) * 100) } : {}),
  };
}
