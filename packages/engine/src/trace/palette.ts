import {
  byteOfLinear,
  LINEAR_OF_BYTE,
  oklabOf,
} from '../core/color/color-space';
import { seededRandom } from '../render/random';

/*
 * The colors a trace has: the picture's own, as many as asked for. Pure.
 */

/** Bits a channel keeps in the palette's color histogram. */
const PALETTE_BITS = 5;
const PALETTE_ROUNDS = 16;

const hex = (rgb: readonly number[]) =>
  `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

const distance2 = (a: ArrayLike<number>, at: number, b: ArrayLike<number>) =>
  (a[at] - b[0]) ** 2 + (a[at + 1] - b[1]) ** 2 + (a[at + 2] - b[2]) ** 2;

/**
 * At most `colors` colors for the opaque pixels of `rgba` (alpha 255), as
 * `#rrggbb`: k-means in Oklab over the picture's colors (a histogram of
 * PALETTE_BITS a channel), each weighed by the square root of how many
 * pixels have it, so a small color of its own (an eye) keeps a place
 * against the shades of a large one; each color is then the mean of its
 * pixels. Seeded, so the same picture gives the same palette. Most used
 * first; empty when nothing is opaque.
 */
export function tracePalette(rgba: Uint8Array, colors: number): string[] {
  const shift = 8 - PALETTE_BITS;
  const bins = new Map<number, number[]>();
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] !== 255) continue;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const key =
      ((r >> shift) << (2 * PALETTE_BITS)) |
      ((g >> shift) << PALETTE_BITS) |
      (b >> shift);
    const bin = bins.get(key);
    if (bin) {
      bin[0] += LINEAR_OF_BYTE[r];
      bin[1] += LINEAR_OF_BYTE[g];
      bin[2] += LINEAR_OF_BYTE[b];
      bin[3]++;
    } else
      bins.set(key, [
        LINEAR_OF_BYTE[r],
        LINEAR_OF_BYTE[g],
        LINEAR_OF_BYTE[b],
        1,
      ]);
  }
  const n = bins.size;
  if (!n || colors < 1) return [];
  // Each color: its mean in Oklab, its pixels, its weight.
  const points = new Float64Array(n * 3);
  const counts = new Float64Array(n);
  const weights = new Float64Array(n);
  const lab = [0, 0, 0];
  let p = 0;
  for (const [r, g, b, count] of bins.values()) {
    oklabOf(r / count, g / count, b / count, lab);
    points.set(lab, p * 3);
    counts[p] = count;
    weights[p++] = Math.sqrt(count);
  }

  // k-means++: each next center is a color, likelier the farther and the weightier.
  const random = seededRandom(1);
  const centers: number[][] = [];
  const nearest = new Float64Array(n).fill(Number.POSITIVE_INFINITY);
  let pick = Math.floor(random() * n);
  while (centers.length < colors) {
    const center = Array.from(points.subarray(pick * 3, pick * 3 + 3));
    centers.push(center);
    let sum = 0;
    for (let q = 0; q < n; q++) {
      nearest[q] = Math.min(nearest[q], distance2(points, q * 3, center));
      sum += nearest[q] * weights[q];
    }
    if (!sum) break; // Every color is a center already.
    let left = random() * sum;
    pick = 0;
    while (pick < n - 1 && left >= nearest[pick] * weights[pick]) {
      left -= nearest[pick] * weights[pick++];
    }
  }

  const owner = new Int32Array(n).fill(-1);
  const sums = centers.map(() => [0, 0, 0, 0]);
  for (let round = 0; round < PALETTE_ROUNDS; round++) {
    let moved = 0;
    for (const s of sums) s.fill(0);
    for (let q = 0; q < n; q++) {
      let best = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (let c = 0; c < centers.length; c++) {
        const d = distance2(points, q * 3, centers[c]);
        if (d < bestDistance) {
          bestDistance = d;
          best = c;
        }
      }
      if (owner[q] !== best) moved++;
      owner[q] = best;
      const s = sums[best];
      const w = weights[q];
      s[0] += points[q * 3] * w;
      s[1] += points[q * 3 + 1] * w;
      s[2] += points[q * 3 + 2] * w;
      s[3] += w;
    }
    sums.forEach((s, c) => {
      if (s[3]) centers[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    });
    if (!moved) break;
  }

  // Each center's color: the mean of its pixels, in linear light.
  const means = centers.map(() => [0, 0, 0, 0]);
  let q = 0;
  for (const [r, g, b, count] of bins.values()) {
    const mean = means[owner[q++]];
    mean[0] += r;
    mean[1] += g;
    mean[2] += b;
    mean[3] += count;
  }
  const palette = means
    .filter((mean) => mean[3] > 0)
    .sort((a, b) => b[3] - a[3])
    .map((mean) => hex(mean.slice(0, 3).map((v) => byteOfLinear(v / mean[3]))));
  return [...new Set(palette)];
}
