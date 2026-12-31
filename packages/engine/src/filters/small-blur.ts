/*
 * A Gaussian blur of a few pixels, or less than one, that is really that
 * wide. Three box blurs (`core/pixels/box-blur.ts`) stand for a Gaussian from
 * about 2 px on: below that their widths are whole odd numbers, so under
 * 0.58 px nothing is blurred at all and 0.6 to 1 all come out the same.
 * Reading a Gaussian at the pixels fails as well: at 0.34 px it spreads a
 * fifth of what it should. The discrete Gaussian, e^−t·Iₙ(t) with t = σ²
 * (Iₙ the modified Bessel function), has the asked spread at any size: the
 * smoothing whose repeats add up on pixels as the Gaussian's do on a line
 * (Lindeberg). Pure: weights any engine blurs with, and the blur on bytes.
 */

/** From this sigma on, three box blurs are as good and faster. */
export const SMALL_BLUR = 2;

/** Weights under this are left out: a 255th of a level at the strongest edge would need more. */
const LEAST = 4e-4;

/**
 * The blur's weights from the middle out: the pixel's own, then that of
 * each of the two pixels 1, 2, … away. They add up to 1 over both sides.
 */
export function discreteGaussian(sigma: number): number[] {
  const t = Math.max(0, sigma) ** 2;
  const half = t / 2;
  const weights: number[] = [];
  let lead = Math.exp(-t);
  for (let n = 0; ; n++) {
    // Iₙ(t) = Σ (t/2)^(2k+n) / (k! (k+n)!), its first factor kept in `lead`.
    let term = lead;
    let sum = 0;
    for (let k = 1; term > sum * 1e-12; k++) {
      sum += term;
      term *= (half * half) / (k * (k + n));
    }
    if (n > 0 && sum < LEAST) break;
    weights.push(sum);
    lead *= half / (n + 1);
  }
  const total = weights.reduce((all, w, n) => all + (n ? 2 * w : w), 0);
  return weights.map((w) => w / total);
}

/** How many pixels round each the blur reads. */
export const smallBlurReach = (sigma: number) =>
  discreteGaussian(sigma).length - 1;

/**
 * The red, green and blue of RGBA `data` blurred by `sigma`, unrounded, as
 * floats 3 a pixel; the picture's edge goes on past it.
 */
export function smallBlur(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  sigma: number,
): Float32Array {
  const weights = discreteGaussian(sigma);
  const reach = weights.length - 1;
  const span = width * 3;
  // Across: each line with its ends carried on past it.
  const across = new Float32Array(span * height);
  const line = new Float32Array((width + 2 * reach) * 3);
  const start = reach * 3;
  const offsets = weights.slice(1).map((_, n) => (n + 1) * 3);
  for (let y = 0; y < height; y++) {
    let from = y * width * 4;
    for (let at = start; at < start + span; at += 3, from += 4) {
      line[at] = data[from];
      line[at + 1] = data[from + 1];
      line[at + 2] = data[from + 2];
    }
    for (let x = 0; x < start; x++) {
      line[x] = line[start + (x % 3)];
      line[start + span + x] = line[start + span - 3 + (x % 3)];
    }
    weighed(
      line,
      start,
      offsets.map((off) => start - off),
      offsets.map((off) => start + off),
      weights,
      across,
      y * span,
      span,
    );
  }
  // Down, from whole rows.
  const out = new Float32Array(span * height);
  for (let y = 0; y < height; y++) {
    weighed(
      across,
      y * span,
      offsets.map((_, n) => Math.max(0, y - n - 1) * span),
      offsets.map((_, n) => Math.min(height - 1, y + n + 1) * span),
      weights,
      out,
      y * span,
      span,
    );
  }
  return out;
}

/**
 * `count` values into `to[at…]`: each the one at `own` by the first weight,
 * and those as far on from `before[n]` and `after[n]` by the others. Four
 * distances at a time, so a value is written once for each four.
 */
function weighed(
  from: Float32Array,
  own: number,
  before: readonly number[],
  after: readonly number[],
  weights: readonly number[],
  to: Float32Array,
  at: number,
  count: number,
) {
  for (let first = 0; first === 0 || first < before.length; first += 4) {
    const [w1 = 0, w2 = 0, w3 = 0, w4 = 0] = weights.slice(first + 1);
    const [b1 = own, b2 = own, b3 = own, b4 = own] = before.slice(first);
    const [a1 = own, a2 = own, a3 = own, a4 = own] = after.slice(first);
    const w0 = first ? 0 : weights[0];
    for (let i = 0; i < count; i++) {
      const sum =
        w1 * (from[b1 + i] + from[a1 + i]) +
        w2 * (from[b2 + i] + from[a2 + i]) +
        w3 * (from[b3 + i] + from[a3 + i]) +
        w4 * (from[b4 + i] + from[a4 + i]);
      to[at + i] = first ? to[at + i] + sum : w0 * from[own + i] + sum;
    }
  }
}
