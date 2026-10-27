// How noisy a part of a picture is beside what is around it, channel by
// channel: a camera leaves the same noise on every pixel of a brightness,
// so a fill without it (or with another) shows even where its color and
// detail match. Read only in flat places, where noise is all there is.
// Pure.

import type { Pixels } from '@photo/engine';

import {
  blur,
  channel,
  lightness,
  type Mask,
  median,
  ringOf,
  ringReach,
} from './scales';

/** Below this share of the picture's structure a pixel is flat. */
const FLAT_SHARE = 0.4;
/** The least flat pixels a side needs to be read. */
const LEAST = 64;

export type Rgb = { r: number; g: number; b: number };

export type NoiseMatch = {
  /** The noise in the part and around it: its standard deviation per channel, 0–1. Null where too few flat pixels. */
  inside: Rgb | null;
  around: Rgb | null;
  /** Inside ÷ around per channel, and their mean: 1 the same, below 1 cleaner, above noisier. */
  ratio: (Rgb & { mean: number }) | null;
};

/**
 * How much each pixel's structure stands out (the gradient of its 1.5 px
 * blur), and the value below which `FLAT_SHARE` of the picture lies.
 */
export function flatness(light: Float32Array, width: number, height: number) {
  const smooth = blur(light, width, height, 1.5);
  const structure = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      structure[p] = Math.hypot(
        smooth[p + 1] - smooth[p - 1],
        smooth[p + width] - smooth[p - width],
      );
    }
  }
  const sorted = Float32Array.from(structure).sort();
  return { structure, flat: sorted[Math.floor(sorted.length * FLAT_SHARE)] };
}

/**
 * A channel's noise at each pixel: the picture through Immerkær's mask
 * ([1 −2 1] across times [1 −2 1] down), which a slope or a curve of the
 * picture leaves at nothing; even noise of deviation σ comes out at 6σ.
 */
export function residual(values: Float32Array, width: number, height: number) {
  const out = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      const row = (q: number) => values[q - 1] - 2 * values[q] + values[q + 1];
      out[p] = row(p - width) - 2 * row(p) + row(p + width);
    }
  }
  return out;
}

/** The noise's deviation from residuals, robustly: the median's, so an edge or two don't count. */
export const deviationOf = (residuals: number[]) =>
  (1.4826 * median(residuals.map(Math.abs))) / 6;

/**
 * The noise of `part` of `picture` (its flat pixels) against the flat
 * pixels around it (a twentieth of the shorter side out, at least 16 px),
 * per channel. A pixel is flat where the picture's structure is in its
 * lowest 40 %, judged over the whole picture so both sides are held to the
 * same mark.
 */
export function noiseMatch(picture: Pixels, part: Mask): NoiseMatch {
  const { width, height } = picture;
  const { structure, flat } = flatness(lightness(picture), width, height);
  const ring = ringOf(part, width, height, ringReach(width, height));
  const sides = { inside: [[], [], []], around: [[], [], []] } as Record<
    'inside' | 'around',
    number[][]
  >;
  const residuals = [0, 1, 2].map((c) =>
    residual(channel(picture, c), width, height),
  );
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (structure[p] > flat) continue;
      const side = part[p] > 127 ? 'inside' : ring[p] ? 'around' : null;
      if (!side) continue;
      for (let c = 0; c < 3; c++) sides[side][c].push(residuals[c][p]);
    }
  }
  const read = (lists: number[][]): Rgb | null =>
    lists[0].length < LEAST
      ? null
      : {
          r: deviationOf(lists[0]),
          g: deviationOf(lists[1]),
          b: deviationOf(lists[2]),
        };
  const inside = read(sides.inside);
  const around = read(sides.around);
  const share = (a: number, b: number) =>
    b > 0 ? a / b : a > 0 ? Infinity : 1;
  const round3 = (v: number) => Math.round(v * 1000) / 1000;
  if (!inside || !around) return { inside, around, ratio: null };
  const ratio = {
    r: share(inside.r, around.r),
    g: share(inside.g, around.g),
    b: share(inside.b, around.b),
  };
  const rounded = (v: Rgb) => ({
    r: round3(v.r),
    g: round3(v.g),
    b: round3(v.b),
  });
  return {
    inside: rounded(inside),
    around: rounded(around),
    ratio: {
      ...rounded(ratio),
      mean: round3((ratio.r + ratio.g + ratio.b) / 3),
    },
  };
}
