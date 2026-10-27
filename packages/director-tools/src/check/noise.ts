// How noisy a part of a picture is beside what is around it, channel by
// channel: a camera leaves the same noise on every pixel of a brightness,
// so a fill without it (or with another) shows even where its color and
// detail match. Read only in flat places, where noise is all there is.
// Pure; what it takes is in scales.ts.

import type { Pixels } from '@photo/engine';

import {
  blur,
  channel,
  grow,
  lightness,
  type Mask,
  type MeasureProblem,
  readable,
  ringOf,
  ringReach,
  sizeProblem,
} from './scales';

/** The blur (px) a pixel's structure is read through: past the grain, so the noise itself does not make a pixel look structured, alike inside and around. */
const STRUCTURE_BLUR = 3;
/**
 * A pixel is flat when its structure (the gradient of that blur, lightness
 * a pixel) is under this: two levels of 255 a pixel, a slope no texture
 * keeps at that size, and above what grain up to about 30 levels deep
 * leaves after the blur.
 */
const FLAT = 2 / 255;
/** The least flat pixels a side needs to be read: enough that the estimate is within about a tenth. */
const LEAST = 64;
/** Noise under this (0–1, a twentieth of a level) is none: a render, or a channel held flat. */
const NONE = 0.05 / 255;

type Rgb = { r: number; g: number; b: number };

export type NoiseMatch = {
  /** The noise in the part and around it: its standard deviation per channel, 0–1. Null where too few flat pixels. */
  inside: Rgb | null;
  around: Rgb | null;
  /** Inside ÷ around per channel, and their mean: 1 the same, below 1 cleaner, above noisier. */
  ratio: (Rgb & { mean: number }) | null;
  /** Why there is no ratio. */
  why?: string;
};

/**
 * The flat pixels (1): where the gradient of the picture's lightness
 * blurred by `STRUCTURE_BLUR` px is under `FLAT` all over the 3 × 3 the
 * residual reads at the pixel. A texture's crest has no slope at its very
 * top, but its curvature there reads as noise: only a place flat all
 * round counts. The same mark for every part of the picture.
 */
export function flatness(
  light: Float32Array,
  width: number,
  height: number,
): Mask {
  const smooth = blur(light, width, height, STRUCTURE_BLUR);
  const sloped = new Uint8Array(width * height).fill(255);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      const structure = Math.hypot(
        (smooth[p + 1] - smooth[p - 1]) / 2,
        (smooth[p + width] - smooth[p - width]) / 2,
      );
      if (structure < FLAT) sloped[p] = 0;
    }
  }
  const near = grow(sloped, width, height, 1);
  const flat = new Uint8Array(width * height);
  for (let p = 0; p < flat.length; p++) flat[p] = near[p] ? 0 : 1;
  return flat;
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

/**
 * The noise's deviation from the sum of `count` residuals' sizes, as
 * Immerkær: √(π/2) × their mean ÷ 6. A mean, not a median: the pixels are
 * flat already (texture left out by `flatness`), and a median of the
 * residuals of whole levels steps at low noise.
 */
export const deviationOf = (sum: number, count: number) =>
  count ? (Math.sqrt(Math.PI / 2) * (sum / count)) / 6 : 0;

const round3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * The noise of `part` of `picture` (its flat pixels) against the flat
 * pixels around it (a twentieth of the shorter side out, at least 16 px),
 * per channel. Pixels next to a clipped channel (0 or 255) or a
 * transparent one are left out: they hold no noise. Null sides when too
 * few flat pixels (a picture all texture); a null ratio says why. A
 * problem when the part is not the picture's size.
 */
export function noiseMatch(
  picture: Pixels,
  part: Mask,
): NoiseMatch | MeasureProblem {
  const problem = sizeProblem(picture, { part });
  if (problem) return problem;
  const { width, height } = picture;
  const flat = flatness(lightness(picture), width, height);
  const ok = readable(picture);
  const ring = ringOf(part, width, height, ringReach(width, height));
  const sums = { inside: [0, 0, 0], around: [0, 0, 0] };
  const counts = { inside: 0, around: 0 };
  const residuals = [0, 1, 2].map((c) =>
    residual(channel(picture, c), width, height),
  );
  for (let p = 0; p < width * height; p++) {
    if (!flat[p] || !ok[p]) continue;
    const side = part[p] > 127 ? 'inside' : ring[p] ? 'around' : null;
    if (!side) continue;
    counts[side] += 1;
    for (let c = 0; c < 3; c++) sums[side][c] += Math.abs(residuals[c][p]);
  }
  const read = (side: 'inside' | 'around'): Rgb | null =>
    counts[side] < LEAST
      ? null
      : {
          r: deviationOf(sums[side][0], counts[side]),
          g: deviationOf(sums[side][1], counts[side]),
          b: deviationOf(sums[side][2], counts[side]),
        };
  const inside = read('inside');
  const around = read('around');
  const rounded = (v: Rgb) => ({
    r: round3(v.r),
    g: round3(v.g),
    b: round3(v.b),
  });
  const shown = (v: Rgb | null) => (v ? rounded(v) : null);
  const none = (v: Rgb) => Math.max(v.r, v.g, v.b) < NONE;
  const without = (why: string): NoiseMatch => ({
    inside: shown(inside),
    around: shown(around),
    ratio: null,
    why,
  });
  if (!inside) return without('too few flat pixels in the part');
  if (!around) return without('too few flat pixels around the part');
  if (none(around)) {
    return without(
      none(inside) ? 'no noise to measure' : 'no noise around to compare with',
    );
  }
  // A channel held flat around (none in it) is left out of the mean.
  const channels = (['r', 'g', 'b'] as const).filter((c) => around[c] >= NONE);
  const ratio = Object.fromEntries(
    (['r', 'g', 'b'] as const).map((c) => [
      c,
      around[c] >= NONE ? inside[c] / around[c] : 1,
    ]),
  ) as Rgb;
  return {
    inside: rounded(inside),
    around: rounded(around),
    ratio: {
      ...rounded(ratio),
      mean: round3(
        channels.reduce((sum, c) => sum + ratio[c], 0) / channels.length,
      ),
    },
  };
}
