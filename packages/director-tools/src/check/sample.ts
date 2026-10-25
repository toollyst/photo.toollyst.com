// The color sampler and the histogram's numbers (Photoshop's Info and
// Histogram panels, Lightroom's clipping): pure functions over RGBA bytes
// read at the picture's own size, so the numbers are the file's.

import { type ColorSettings, cmykOf, hsbOf, labOf } from '@photo/engine';

import { type MeasuredPixels, pastWhite } from './pixels';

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
  /** How opaque, 0–1, when not wholly. */
  alpha?: number;
  /**
   * The color as the engine holds it, 0–1 a channel, when it is past
   * that: above 1 brighter than white, below 0 outside sRGB (the other
   * numbers are of the color cut to 0–1, as an 8-bit file holds it).
   */
  float?: [number, number, number];
};

/**
 * The average color of every pixel read (a sampler's square), see-through
 * pixels counting by how much they show, and its ink when `color` settings
 * are given. Null when nothing shows.
 */
export function averageColor(
  pixels: MeasuredPixels,
  color?: ColorSettings,
): ColorReading | null {
  // The engine's levels when given (past white too), else the bytes.
  const data = pixels.levels ?? pixels.data;
  const sum = [0, 0, 0];
  let weight = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    sum[0] += data[i] * a;
    sum[1] += data[i + 1] * a;
    sum[2] += data[i + 2] * a;
    weight += a;
  }
  if (!weight) return null;
  const held = sum.map((value) => value / weight);
  const past = held.some((v) => v < -0.5 || v > 255.5);
  const [r, g, b] = held.map((v) => Math.min(255, Math.max(0, v)));
  const alpha = weight / 255 / (data.length / 4);
  const rgb = [r, g, b].map(whole) as [number, number, number];
  const ink = color ? cmykOf(color, r, g, b) : null;
  return {
    hex: `#${rgb.map(hex).join('')}`,
    rgb,
    hsb: hsbOf(r, g, b).map(whole) as [number, number, number],
    lab: labOf(r, g, b).map(whole) as [number, number, number],
    ...(ink ? { cmyk: ink as [number, number, number, number] } : {}),
    ...(alpha < 0.995 ? { alpha: Math.round(alpha * 100) / 100 } : {}),
    ...(past
      ? {
          float: held.map((v) => Math.round((v / 255) * 1000) / 1000) as [
            number,
            number,
            number,
          ],
        }
      : {}),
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
  /** Percent of pixels with a channel at 0 (shadows) or 255 (highlights): lost detail. */
  clipped: { shadows: number; highlights: number };
  /** Luminosity in 16 bins from black to white, percent of the pixels in each. */
  bins: number[];
  /** Percent of the pixels read that don't show at all, when any. */
  clear?: number;
  /** Percent of the pixels shown with a channel brighter than white (above 255), when any. */
  pastWhite?: number;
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

/** The histogram of the pixels that show (alpha over half). Null when none does. */
export function histogramOf(pixels: MeasuredPixels): Histogram | null {
  const { data } = pixels;
  const counts = [0, 1, 2, 3].map(() => new Uint32Array(256));
  let shown = 0;
  let shadows = 0;
  let highlights = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    shown++;
    counts[0][Math.round(0.3 * r + 0.59 * g + 0.11 * b)]++;
    counts[1][r]++;
    counts[2][g]++;
    counts[3][b]++;
    if (r === 0 || g === 0 || b === 0) shadows++;
    if (r === 255 || g === 255 || b === 255) highlights++;
  }
  if (!shown) return null;
  const all = data.length / 4;
  const bins = Array.from({ length: BINS }, (_, bin) => {
    let n = 0;
    for (let v = bin * (256 / BINS); v < (bin + 1) * (256 / BINS); v++) {
      n += counts[0][v];
    }
    return one((n / shown) * 100);
  });
  const [luminosity, red, green, blue] = counts.map((each) =>
    numbersOf(each, shown),
  );
  return {
    pixels: shown,
    luminosity,
    red,
    green,
    blue,
    clipped: {
      shadows: one((shadows / shown) * 100),
      highlights: one((highlights / shown) * 100),
    },
    bins,
    ...(shown < all ? { clear: one(((all - shown) / all) * 100) } : {}),
    ...pastWhite(pixels),
  };
}
