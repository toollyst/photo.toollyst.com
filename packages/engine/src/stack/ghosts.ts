import { boxBlur } from '../core/pixels/box-blur';

/*
 * What moved between the exposures of a bracket, so that a merge shows it
 * once: where a shot isn't what the reference says it would be at its
 * exposure, the reference is used in its place. How one exposure's light
 * becomes another's is read off the pictures themselves (their histograms
 * matched, a color at a time: Grosch, 2006), so neither the camera's curve
 * nor its times are needed. A color the reference holds clipped may be
 * many in the other shot, and any of them will do; there the shot is
 * asked of its neighbour nearer the reference instead. Worked out on
 * small copies, already lined up. Pure.
 */

/** A small copy of a shot: colors 0–1, three a pixel, and which pixels it has at all. */
export type SmallShot = { data: Float32Array; covered: Uint8Array };

export type GhostAmount = 'low' | 'medium' | 'high';

/** How far from what it should be a color may be (of 1) before it is something else. */
const APART: Record<GhostAmount, number> = {
  low: 0.18,
  medium: 0.1,
  high: 0.06,
};

const LEVELS = 256;
/** Lighter or darker than this, the reference holds nothing but that it is. */
const CLIPPED = [0.02, 0.98];

/** The least and most a level of the reference is in the other shot. */
type Curve = { low: Float32Array; high: Float32Array };

/** How each level of color `c` of `from` shows in `to`: their histograms matched. */
function curveOf(from: SmallShot, to: SmallShot, c: number): Curve {
  const a = new Float64Array(LEVELS);
  const b = new Float64Array(LEVELS);
  let count = 0;
  for (let p = 0; p < from.covered.length; p++) {
    if (!from.covered[p] || !to.covered[p]) continue;
    a[Math.round(from.data[p * 3 + c] * (LEVELS - 1))]++;
    b[Math.round(to.data[p * 3 + c] * (LEVELS - 1))]++;
    count++;
  }
  const low = new Float32Array(LEVELS);
  const high = new Float32Array(LEVELS);
  let below = 0;
  let level = 0;
  let sum = b[0];
  // A thousandth of the picture either way is chance, not the curve.
  const loose = count / 1000;
  for (let v = 0; v < LEVELS; v++) {
    const least = below + loose;
    below += a[v];
    const most = Math.max(least, below - loose);
    while (level < LEVELS - 1 && sum <= least) sum += b[++level];
    low[v] = level / (LEVELS - 1);
    let top = level;
    let upTo = sum;
    while (top < LEVELS - 1 && upTo < most) upTo += b[++top];
    high[v] = top / (LEVELS - 1);
  }
  return { low, high };
}

/** How far each pixel of `shot` is from what `from` says it would be; -1 where that says nothing. */
function strangeness(from: SmallShot, shot: SmallShot): Float32Array {
  const curves = [0, 1, 2].map((c) => curveOf(from, shot, c));
  const out = new Float32Array(from.covered.length);
  for (let p = 0; p < out.length; p++) {
    if (!from.covered[p] || !shot.covered[p]) {
      out[p] = -1;
      continue;
    }
    let most = 0;
    let clipped = 0;
    for (let c = 0; c < 3; c++) {
      const v = from.data[p * 3 + c];
      if (v < CLIPPED[0] || v > CLIPPED[1]) clipped++;
      const level = Math.round(v * (LEVELS - 1));
      const { low, high } = curves[c];
      const now = shot.data[p * 3 + c];
      const off = Math.max(low[level] - now, now - high[level], 0);
      if (off > most) most = off;
    }
    // Clipped all through and yet as it may be: nothing was said.
    out[p] = clipped === 3 && most < APART.high ? -1 : most;
  }
  return out;
}

/** The most of `values` within a cell of each. */
function widened(values: Float32Array, width: number, height: number) {
  const out = new Float32Array(values.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let most = 0;
      for (let j = Math.max(0, y - 2); j <= Math.min(height - 1, y + 2); j++) {
        for (let i = Math.max(0, x - 2); i <= Math.min(width - 1, x + 2); i++) {
          const v = values[j * width + i];
          if (v > most) most = v;
        }
      }
      out[y * width + x] = most;
    }
  }
  return out;
}

/**
 * How much of each shot may show at each pixel (0–1): `shots` in order
 * from the darkest to the lightest, `reference` the one that shows
 * everywhere.
 */
export function ghostShares(
  shots: SmallShot[],
  reference: number,
  width: number,
  height: number,
  amount: GhostAmount,
): Float32Array[] {
  const limit = APART[amount];
  const out = shots.map(() => new Float32Array(width * height).fill(1));
  const moved = shots.map(() => new Float32Array(width * height));
  const order = shots
    .map((_, k) => k)
    .filter((k) => k !== reference)
    .sort((a, b) => Math.abs(a - reference) - Math.abs(b - reference));
  for (const k of order) {
    const next = k < reference ? k + 1 : k - 1;
    const seen = strangeness(shots[reference], shots[k]);
    const beside =
      next === reference ? null : strangeness(shots[next], shots[k]);
    const found = moved[k];
    for (let p = 0; p < found.length; p++) {
      let off = seen[p];
      // What the reference can't say, the shot beside it may, where that one is right itself.
      if (off < 0 && beside && beside[p] >= 0) {
        off = moved[next][p] > 0.5 ? 1 : beside[p];
      }
      // An edge a hair out of line is off by a little in a thin line: a mean keeps those small.
      found[p] = Math.max(0, off);
    }
    boxBlur(found, width, height, 1.2, 1);
    for (let p = 0; p < found.length; p++) {
      found[p] = Math.min(
        1,
        Math.max(0, (found[p] - limit * 0.6) / (limit * 0.6)),
      );
    }
    const wide = widened(found, width, height);
    boxBlur(wide, width, height, 1.5, 1);
    for (let p = 0; p < wide.length; p++) {
      found[p] = wide[p];
      out[k][p] = 1 - Math.min(1, wide[p] * 1.2);
    }
  }
  return out;
}
