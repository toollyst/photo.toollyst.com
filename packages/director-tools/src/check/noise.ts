// How noisy a part of a picture is beside what is around it, channel by
// channel: a camera leaves the same noise on every pixel of a brightness,
// so a fill without it (or with another) shows even where its color and
// detail match. Read only in flat places, where noise is all there is.
// Pure; what it takes is in scales.ts.

import type { Pixels } from '@photo/engine';
import type { Runner } from './runner';
import {
  deviationOf,
  type Mask,
  type MeasureProblem,
  type PartReading,
  partReading,
  partReadingOn,
  residualAt,
  sizeProblem,
} from './scales';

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
  const around = partReading(picture, part);
  return around ? noiseOfPart(around) : EMPTY;
}

const EMPTY: NoiseMatch = {
  inside: null,
  around: null,
  ratio: null,
  why: 'the part is empty',
};

/** `noiseMatch`, the passes it reads run by `runner`. */
export async function noiseMatchOn(
  picture: Pixels,
  part: Mask,
  runner: Runner,
): Promise<NoiseMatch | MeasureProblem> {
  const problem = sizeProblem(picture, { part });
  if (problem) return problem;
  const around = await partReadingOn(picture, part, runner, ['flat', 'ring']);
  return around ? noiseOfPart(around) : EMPTY;
}

/** `noiseMatch` of a part's reading, which the other measures of the part share. */
export function noiseOfPart({ reading, part, ring }: PartReading): NoiseMatch {
  const { width, height, data } = reading.picture;
  const flat = reading.flat();
  const ok = reading.readable();
  const near = ring();
  // Each side's sums per channel (0–2 inside, 3–5 around), added in the
  // pixels' order.
  const sum = new Float64Array(6);
  const counts = { inside: 0, around: 0 };
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (!flat[p] || !ok[p]) continue;
      const inside = part[p] > 127;
      if (!inside && !near[p]) continue;
      if (inside) counts.inside += 1;
      else counts.around += 1;
      const at = inside ? 0 : 3;
      sum[at] += Math.abs(residualAt(data, p, width, 4, 0)) / 255;
      sum[at + 1] += Math.abs(residualAt(data, p, width, 4, 1)) / 255;
      sum[at + 2] += Math.abs(residualAt(data, p, width, 4, 2)) / 255;
    }
  }
  const sums = { inside: sum.subarray(0, 3), around: sum.subarray(3) };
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
