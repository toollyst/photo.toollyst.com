import {
  byteOfLinear,
  LINEAR_OF_BYTE,
  oklabOf,
} from '../core/color/color-space';
import { seededRandom } from '../render/random';
import {
  type TraceSettings,
  traceOptions,
  type VtracerOptions,
} from './settings';

/*
 * What VTracer is given for a trace, from the picture's pixels. Pure, shared
 * by the worker and the tests.
 *
 * - Transparency: a pixel under half covered is left out (Illustrator's
 *   Image Trace ignores the clear), the rest is traced as the color it
 *   shows, whole. VTracer leaves out only fully clear pixels and only when
 *   it clusters colors; its watershed and black-and-white modes trace them
 *   as their color (black), so a cut-out picture got a dark ground. There a
 *   clear pixel is a color the picture does not have (`drop`), whose shapes
 *   are taken out of the file (`withoutFill`); in black and white, white.
 * - Colors: the palette is the picture's own (`tracePalette`), and VTracer
 *   maps its shapes to it. Its own palette (`maxColors`) averages
 *   the shapes it merges into dull colors, so shaded fur came out nearest
 *   the dark of an eye: a dark patch where the picture had none.
 */

/** Alpha from which a pixel is traced (as a whole pixel), out of 255. */
export const TRACE_ALPHA = 128;

/** Bits a channel keeps in the palette's color histogram. */
const PALETTE_BITS = 5;
const PALETTE_ROUNDS = 16;

export type TraceInput = {
  /** The pixels, each clear or opaque. */
  rgba: Uint8Array;
  options: VtracerOptions;
  /** A fill whose shapes are the clear pixels, to take out of the file; none when VTracer leaves them out. */
  drop: string | null;
};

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

/** Of black, white and the brightest colors, the one farthest from every color of `palette`. */
function unusedColor(palette: string[]): string {
  const rgbs = palette.map((color) =>
    [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)),
  );
  let best = '#ff00ff';
  let bestDistance = -1;
  for (let corner = 0; corner < 8; corner++) {
    const rgb = [corner & 1, corner & 2, corner & 4].map((on) =>
      on ? 255 : 0,
    );
    const d = Math.min(...rgbs.map((other) => distance2(rgb, 0, other)));
    if (d > bestDistance) {
      bestDistance = d;
      best = hex(rgb);
    }
  }
  return best;
}

/** What VTracer is given for a trace of `rgba` (unpremultiplied, as a canvas reads it). */
export function traceInput(
  rgba: Uint8Array,
  settings: TraceSettings,
): TraceInput {
  const pixels = new Uint8Array(rgba);
  let clear = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < TRACE_ALPHA) {
      pixels.fill(0, i, i + 4);
      clear++;
    } else pixels[i + 3] = 255;
  }
  const { maxColors, ...options } = traceOptions(settings);
  if (options.clustering === 'bw') {
    // Black and white traces the dark alone: the clear as white.
    for (let i = 0; i < pixels.length; i += 4) {
      if (!pixels[i + 3]) pixels.fill(255, i, i + 4);
    }
    return { rgba: pixels, options, drop: null };
  }
  const palette = tracePalette(pixels, maxColors ?? 0);
  if (options.clustering === 'color-cluster' || !clear) {
    // Color clusters leave fully clear pixels out themselves.
    return {
      rgba: pixels,
      options: palette.length ? { ...options, palette } : options,
      drop: null,
    };
  }
  const drop = unusedColor(palette);
  const key = [1, 3, 5].map((at) =>
    Number.parseInt(drop.slice(at, at + 2), 16),
  );
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) pixels.set([...key, 255], i);
  }
  return {
    rgba: pixels,
    options: { ...options, palette: [...palette, drop] },
    drop,
  };
}

/** An SVG file VTracer wrote, without the paths filled with `color`. */
export function withoutFill(svg: string, color: string): string {
  const fill = color.replace('#', '#?');
  return svg.replace(
    new RegExp(`<path\\b[^>]*\\bfill="${fill}"[^>]*/>\\s*`, 'gi'),
    '',
  );
}
