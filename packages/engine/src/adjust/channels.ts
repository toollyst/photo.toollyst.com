/*
 * Adjustments that rebuild each pixel from its channels: Channel Mixer
 * (each output channel a sum of the input channels), Black & White (gray
 * from how much of each of six colors the pixel holds, as Photoshop
 * weighs them) and Photo Filter (a colored lens over the photo). Pure, on
 * RGBA bytes in place.
 */

import { byteOfLinear, LINEAR_OF_BYTE } from '../core/color/color-space';
import { gray601 } from './tones';

/** One output channel: percent of red, green and blue in, and a constant. */
export type MixRow = {
  red: number;
  green: number;
  blue: number;
  constant: number;
};

export type ChannelMix = {
  red: MixRow;
  green: MixRow;
  blue: MixRow;
  /** One gray from the red row, as Photoshop's Monochrome. */
  monochrome: boolean;
  /** Mixes the light itself (SVG's filters do), not the stored values. */
  linear?: boolean;
};

const mixRow = (row: MixRow, r: number, g: number, b: number) =>
  (row.red * r + row.green * g + row.blue * b) / 100 +
  (row.constant / 100) * 255;

export function channelMixer(data: Uint8ClampedArray, mix: ChannelMix): void {
  if (mix.linear) {
    linearMixer(data, mix);
    return;
  }
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (mix.monochrome) {
      const v = mixRow(mix.red, r, g, b);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
    } else {
      data[i] = mixRow(mix.red, r, g, b);
      data[i + 1] = mixRow(mix.green, r, g, b);
      data[i + 2] = mixRow(mix.blue, r, g, b);
    }
  }
}

/** `channelMixer` in linear light: the constant is a share of full light. */
function linearMixer(data: Uint8ClampedArray, mix: ChannelMix): void {
  const rows = mix.monochrome
    ? [mix.red, mix.red, mix.red]
    : [mix.red, mix.green, mix.blue];
  for (let i = 0; i < data.length; i += 4) {
    const r = LINEAR_OF_BYTE[data[i]];
    const g = LINEAR_OF_BYTE[data[i + 1]];
    const b = LINEAR_OF_BYTE[data[i + 2]];
    for (let c = 0; c < 3; c++) {
      const row = rows[c];
      data[i + c] = byteOfLinear(
        (row.red * r + row.green * g + row.blue * b + row.constant) / 100,
      );
    }
  }
}

/** Percent of each color that reaches the gray (Photoshop: −200–300). */
export type GrayWeights = {
  reds: number;
  yellows: number;
  greens: number;
  cyans: number;
  blues: number;
  magentas: number;
};

/** Photoshop's Black & White default. */
export const DEFAULT_GRAY_WEIGHTS: GrayWeights = {
  reds: 40,
  yellows: 60,
  greens: 40,
  cyans: 60,
  blues: 20,
  magentas: 80,
};

/** The primary (one channel) and secondary (two channels) colors. */
const PRIMARY = ['reds', 'greens', 'blues'] as const;
const SECONDARY: Record<string, keyof GrayWeights> = {
  '01': 'yellows',
  '10': 'yellows',
  '12': 'cyans',
  '21': 'cyans',
  '02': 'magentas',
  '20': 'magentas',
};

/** The two of the six colors a color's gray is made from: its channels in order, largest first, name them. */
const graysOf = (largest: number, second: number) =>
  [SECONDARY[`${largest}${second}`], PRIMARY[largest]] as const;

const inOrder = (rgb: readonly number[]) =>
  [0, 1, 2].sort((x, y) => rgb[y] - rgb[x]);

/**
 * A pixel's gray: its smallest channel, plus the part it shares with its
 * second channel at the secondary color's weight, plus the rest of its
 * largest at the primary's.
 */
export function grayOf(
  r: number,
  g: number,
  b: number,
  weights: GrayWeights,
): number {
  const rgb = [r, g, b];
  const order = inOrder(rgb);
  const [max, mid, min] = order.map((c) => rgb[c]);
  const [secondary, primary] = graysOf(order[0], order[1]);
  return (
    min +
    ((mid - min) * weights[secondary]) / 100 +
    ((max - mid) * weights[primary]) / 100
  );
}

/**
 * How much of what `grayOf` weighs a color by is each of the two colors it
 * is made from, together 1; the first of them all for a gray, which has
 * none.
 */
export function grayShares(
  r: number,
  g: number,
  b: number,
): { id: keyof GrayWeights; share: number }[] {
  const rgb = [r, g, b];
  const order = inOrder(rgb);
  const [max, mid, min] = order.map((c) => rgb[c]);
  const [secondary, primary] = graysOf(order[0], order[1]);
  const share = max > min ? (mid - min) / (max - min) : 1;
  return [
    { id: secondary, share },
    { id: primary, share: 1 - share },
  ];
}

/**
 * Black & White: each pixel's gray (`grayOf`), and a tint of `hue`
 * (0–360) at `saturation` (0–100) that keeps the gray's brightness.
 */
export function blackWhite(
  data: Uint8ClampedArray,
  weights: GrayWeights,
  tint: { hue: number; saturation: number } | null = null,
): void {
  const tone = tint ? tintColor(tint.hue, tint.saturation) : null;
  for (let i = 0; i < data.length; i += 4) {
    const v = grayOf(data[i], data[i + 1], data[i + 2], weights);
    if (!tone) {
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      continue;
    }
    // The tint's offset from its own gray, added to this gray: most in
    // the midtones, none at black or white, which stay as they are.
    const w = Math.min(v, 255 - v) / 127.5;
    data[i] = v + tone[0] * w;
    data[i + 1] = v + tone[1] * w;
    data[i + 2] = v + tone[2] * w;
  }
}

/** A tint as offsets from gray (0–255 units) that sum to no change in brightness. */
export function tintColor(
  hue: number,
  saturation: number,
): [number, number, number] {
  const h = (((hue % 360) + 360) % 360) / 60;
  const s = Math.max(0, Math.min(100, saturation)) / 100;
  const x = 1 - Math.abs((h % 2) - 1);
  const [r, g, b] =
    h < 1
      ? [1, x, 0]
      : h < 2
        ? [x, 1, 0]
        : h < 3
          ? [0, 1, x]
          : h < 4
            ? [0, x, 1]
            : h < 5
              ? [x, 0, 1]
              : [1, 0, x];
  const gray = gray601(r, g, b);
  // Up to half the range either way at full saturation.
  return [(r - gray) * s * 128, (g - gray) * s * 128, (b - gray) * s * 128];
}

/** Photoshop's Photo Filter colors. */
export const PHOTO_FILTERS = {
  'warming-85': '#ec8a00',
  'warming-lba': '#fa9600',
  'warming-81': '#ebb113',
  'cooling-80': '#006dff',
  'cooling-lbb': '#005dff',
  'cooling-82': '#00b5ff',
  red: '#ea1a1a',
  orange: '#f38417',
  yellow: '#f9e31c',
  green: '#19c919',
  cyan: '#1dcbea',
  blue: '#1d35ea',
  violet: '#9b1dea',
  magenta: '#e31de3',
  sepia: '#ac7a33',
  'deep-red': '#ff0000',
  'deep-blue': '#0022cd',
  'deep-emerald': '#008c00',
  'deep-yellow': '#ffd500',
  underwater: '#00c1b1',
} as const;

/**
 * A colored lens: in linear light each channel passes `density` (0–100) of
 * the way to the filter's share of it, and with `preserveLuminosity` the
 * pixel keeps its brightness.
 */
export function photoFilter(
  data: Uint8ClampedArray,
  color: string,
  density: number,
  preserveLuminosity: boolean,
): void {
  const gains = photoFilterGains(color, density, preserveLuminosity);
  if (!gains) return;
  for (let i = 0; i < data.length; i += 4) {
    const r = LINEAR_OF_BYTE[data[i]];
    const g = LINEAR_OF_BYTE[data[i + 1]];
    const b = LINEAR_OF_BYTE[data[i + 2]];
    data[i] = byteOfLinear(r * gains[0]);
    data[i + 1] = byteOfLinear(g * gains[1]);
    data[i + 2] = byteOfLinear(b * gains[2]);
  }
}

/** What the lens (`photoFilter`) multiplies each channel of the light by; null when it changes nothing. */
export function photoFilterGains(
  color: string,
  density: number,
  preserveLuminosity: boolean,
): [number, number, number] | null {
  const d = Math.max(0, Math.min(100, density)) / 100;
  if (!d) return null;
  const hex = Number.parseInt(color.slice(1, 7), 16);
  const lens = [hex >> 16, (hex >> 8) & 255, hex & 255].map(
    (v) => 1 - d + d * LINEAR_OF_BYTE[v],
  );
  const lensY = 0.2126 * lens[0] + 0.7152 * lens[1] + 0.0722 * lens[2];
  const k = preserveLuminosity && lensY > 0 ? 1 / lensY : 1;
  return [lens[0] * k, lens[1] * k, lens[2] * k];
}
