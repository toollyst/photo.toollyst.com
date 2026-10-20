import { boxBlur } from '../core/box-blur';

/*
 * A cut-out made to sit in a new background, no model: light wrap (the
 * background's light spilling over the subject's edge, as it does round
 * anything lit from behind) and grain matching (the subject's noise made
 * the background's: grain added where it is cleaner, softened where it is
 * noisier). Plain arithmetic on RGBA bytes: the subject is what a layer
 * holds so far, the background the picture under the layer.
 */

export type LightWrap = {
  /** How far in from the subject's edge it reaches, pixels. */
  reach: number;
  /** How soft the background's light is (its blur), pixels. */
  soften: number;
  /** 0–1. */
  amount: number;
  /** Screen adds the light; normal lays the background's colors over. */
  mode: 'screen' | 'normal';
};

/**
 * Light wrap on `subject` in place: within `reach` of its edge, the
 * background round it (blurred, only where it shows, not behind the
 * subject) laid over, most at the edge. Its coverage stays as it is.
 */
export function lightWrap(
  subject: Uint8ClampedArray,
  background: Uint8ClampedArray,
  width: number,
  height: number,
  wrap: LightWrap,
): void {
  if (wrap.amount <= 0 || wrap.reach <= 0) return;
  const count = width * height;
  // How much of the subject is round each pixel: 1 deep inside.
  const inside = new Float32Array(count);
  for (let i = 0; i < count; i++) inside[i] = subject[i * 4 + 3] / 255;
  boxBlur(inside, width, height, wrap.reach / 2, 1);
  // The background where it shows, blurred, over how much of it shows.
  const light = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const shows = 1 - subject[i * 4 + 3] / 255;
    light[i * 4] = background[i * 4] * shows;
    light[i * 4 + 1] = background[i * 4 + 1] * shows;
    light[i * 4 + 2] = background[i * 4 + 2] * shows;
    light[i * 4 + 3] = shows;
  }
  boxBlur(light, width, height, Math.max(wrap.soften, wrap.reach / 2), 4);
  for (let i = 0; i < count; i++) {
    const at = i * 4;
    if (subject[at + 3] === 0) continue;
    const shows = light[at + 3];
    if (shows < 1e-3) continue;
    const edge = Math.min(1, Math.max(0, 2 * (1 - inside[i])));
    const w = wrap.amount * edge;
    if (w <= 0) continue;
    for (let c = 0; c < 3; c++) {
      const own = subject[at + c] / 255;
      const lit = light[at + c] / shows / 255;
      const mixed = wrap.mode === 'screen' ? own + lit * (1 - own) : lit;
      subject[at + c] = Math.round((own + (mixed - own) * w) * 255);
    }
  }
}

/** The 25th percentile of |N(0, 1)|: a white noise's σ from a low share of its sizes. */
const QUARTER = 0.318639;

/**
 * The white noise in one channel (0 red, 1 green, 2 blue) of RGBA `data`:
 * its σ in levels, from Immerkær's mask (a Laplacian blind to slopes, its
 * weights' squares summing to 36), by its lower quarter so edges and
 * texture count little. Only where `solid` (the 3 × 3 round each pixel
 * fully opaque), every other pixel each way. 0 with too few.
 */
export function noiseLevel(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  channel: number,
): number {
  const sizes = new Uint32Array(4081);
  let total = 0;
  const at = (x: number, y: number) => data[(y * width + x) * 4 + channel];
  const solid = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (data[((y + dy) * width + x + dx) * 4 + 3] < 255) return false;
      }
    }
    return true;
  };
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      if (!solid(x, y)) continue;
      const size = Math.abs(
        at(x - 1, y - 1) +
          at(x + 1, y - 1) +
          at(x - 1, y + 1) +
          at(x + 1, y + 1) -
          2 * (at(x, y - 1) + at(x - 1, y) + at(x + 1, y) + at(x, y + 1)) +
          4 * at(x, y),
      );
      sizes[size]++;
      total++;
    }
  }
  if (total < 64) return 0;
  let seen = 0;
  for (let size = 0; size < sizes.length; size++) {
    seen += sizes[size];
    if (seen >= total / 4) return size / 6 / QUARTER;
  }
  return 0;
}

/**
 * How much of a 3 × 3 mean to mix in (0–1) for `noiseLevel` to read a
 * white noise `factor` as strong. Mixed by t, the mask's response is
 * (1 − t)·N + t·(N * mean), whose weights' squares sum to
 * 36(1 − t)² + 8t(1 − t)/9 + 16t²/81 (the mask and the mean are both
 * outer products of rows: [1, −2, 1] and [1, 1, 1]).
 */
function softening(factor: number): number {
  const read = (t: number) =>
    Math.sqrt(36 * (1 - t) ** 2 + (8 * t * (1 - t)) / 9 + (16 * t * t) / 81) /
    6;
  if (factor <= read(1)) return 1;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 30; i++) {
    const t = (low + high) / 2;
    if (read(t) > factor) low = t;
    else high = t;
  }
  return (low + high) / 2;
}

/** An integer well mixed (lowbias32): neighbors share nothing. */
function mixed(value: number): number {
  let h = value >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A number 0–1 for a place and a use, the same every time; white noise. */
const uniform = (x: number, y: number, salt: number) =>
  mixed(mixed(mixed(salt) ^ x) ^ y) / 4294967296;

/** A standard normal number for a place and a use, the same every time. */
function gaussian(x: number, y: number, salt: number): number {
  const u = Math.max(1e-9, uniform(x, y, salt * 2));
  const v = uniform(x, y, salt * 2 + 1);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Grain matching on `subject` in place, channel by channel: where it is
 * cleaner than `background`, grain added (the same for a seed and a place
 * every time) to the background's σ; where it is noisier, a little of the
 * mean round each pixel (of its opaque neighbors) mixed in to bring it
 * down, as `noiseLevel` reads it. `amount` 0–1 of the way. Its σs
 * before, red, green and blue, and the background's.
 */
export function matchGrain(
  subject: Uint8ClampedArray,
  background: Uint8ClampedArray,
  width: number,
  height: number,
  { amount, seed }: { amount: number; seed: number },
): { subject: number[]; background: number[] } {
  const own = [0, 1, 2].map((c) => noiseLevel(subject, width, height, c));
  const theirs = [0, 1, 2].map((c) => noiseLevel(background, width, height, c));
  if (amount <= 0) return { subject: own, background: theirs };
  const source = subject.slice();
  for (let c = 0; c < 3; c++) {
    const mine = own[c];
    const target = theirs[c];
    if (!(mine > 0) && !(target > 0)) continue;
    if (target > mine) {
      const add = Math.sqrt(target * target - mine * mine) * amount;
      if (add < 0.05) continue;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          if (source[i + 3] === 0) continue;
          subject[i + c] = Math.round(
            source[i + c] + add * gaussian(x, y, seed * 31 + c),
          );
        }
      }
    } else if (mine > 0) {
      const t = softening(target / mine) * amount;
      if (t < 1e-3) continue;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          if (source[i + 3] === 0) continue;
          let sum = 0;
          let weight = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= height) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx;
              if (nx < 0 || nx >= width) continue;
              const j = (ny * width + nx) * 4;
              const a = source[j + 3];
              sum += source[j + c] * a;
              weight += a;
            }
          }
          const mean = sum / weight;
          subject[i + c] = Math.round(
            source[i + c] + (mean - source[i + c]) * t,
          );
        }
      }
    }
  }
  return { subject: own, background: theirs };
}
