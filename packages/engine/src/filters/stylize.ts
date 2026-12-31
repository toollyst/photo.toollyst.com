/*
 * Photoshop's Stylize, Noise and Other filters that work on each pixel's
 * neighbours: emboss, find edges, solarize, oil paint (Kuwahara), diffuse,
 * wind, tiles, trace contour, high pass, median, dust & scratches, minimum
 * and maximum. Pure, on RGBA bytes
 * (`width` × `height`), returning new bytes; alpha is kept. Find edges,
 * oil paint, the rank filter and diffuse also take floats (levels, 0–255,
 * `levels.ts`) and give floats, nothing rounded or clipped, for the
 * Filter Gallery on the GPU engine.
 */

import { boxBlur, boxMean } from '../core/pixels/box-blur';
import { hash } from './hash';
import { blankOf, copyOf, type LevelPicture, type Levels } from './levels';

type Picture = LevelPicture<Uint8ClampedArray>;

const luma = (d: ArrayLike<number>, i: number) =>
  0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

/** The index of (x, y)'s first value, edges held. */
const indexAt = (p: LevelPicture, x: number, y: number) =>
  (Math.min(p.height - 1, Math.max(0, y)) * p.width +
    Math.min(p.width - 1, Math.max(0, x))) *
  4;

/**
 * Raised like stamped metal: gray, lit from `angle` degrees, the edges'
 * relief `height` pixels deep and `amount` (0–500 %) strong.
 */
export function emboss(
  p: Picture,
  angle: number,
  height: number,
  amount: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(p.data.length);
  const rad = (angle * Math.PI) / 180;
  const dx = Math.cos(rad) * Math.max(1, height);
  const dy = -Math.sin(rad) * Math.max(1, height);
  const k = amount / 100;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const toward = indexAt(p, Math.round(x + dx), Math.round(y + dy));
      const away = indexAt(p, Math.round(x - dx), Math.round(y - dy));
      const v = 128 + (luma(p.data, toward) - luma(p.data, away)) * k;
      const o = (y * p.width + x) * 4;
      out[o] = v;
      out[o + 1] = v;
      out[o + 2] = v;
      out[o + 3] = p.data[o + 3];
    }
  }
  return out;
}

/** Edges drawn dark on white, each channel's own (Sobel). */
export function findEdges<T extends Levels>(p: LevelPicture<T>): T {
  const out = blankOf(p.data);
  const d = p.data;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const o = (y * p.width + x) * 4;
      const n = (sx: number, sy: number) => indexAt(p, x + sx, y + sy);
      for (let c = 0; c < 3; c++) {
        const gx =
          d[n(1, -1) + c] +
          2 * d[n(1, 0) + c] +
          d[n(1, 1) + c] -
          d[n(-1, -1) + c] -
          2 * d[n(-1, 0) + c] -
          d[n(-1, 1) + c];
        const gy =
          d[n(-1, 1) + c] +
          2 * d[n(0, 1) + c] +
          d[n(1, 1) + c] -
          d[n(-1, -1) + c] -
          2 * d[n(0, -1) + c] -
          d[n(1, -1) + c];
        out[o + c] = 255 - Math.hypot(gx, gy) / 2;
      }
      out[o + 3] = d[o + 3];
    }
  }
  return out;
}

/** The bright half turned negative, as a print briefly exposed to light. */
export function solarize(p: Picture): Uint8ClampedArray {
  const out = Uint8ClampedArray.from(p.data);
  for (let i = 0; i < out.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      if (out[i + c] > 127) out[i + c] = 255 - out[i + c];
    }
  }
  return out;
}

/**
 * Painted in strokes `radius` pixels wide (the Kuwahara filter): each
 * pixel takes the mean of whichever of the four boxes it corners has the
 * least variance, so flat parts flatten and edges stay sharp.
 */
export function oilPaint<T extends Levels>(
  p: LevelPicture<T>,
  radius: number,
): T {
  const { width, height } = p;
  const r = Math.max(1, Math.round(radius));
  const count = width * height;
  // Box means of each channel and of brightness squared, (2r+1)/2 boxes
  // offset to each quadrant: a box of half size r/2 centered r/2 away.
  const half = Math.max(1, Math.round(r / 2));
  const means = new Float32Array(count * 4);
  const squares = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    means.set(
      [
        p.data[i * 4],
        p.data[i * 4 + 1],
        p.data[i * 4 + 2],
        luma(p.data, i * 4),
      ],
      i * 4,
    );
    const l = luma(p.data, i * 4);
    squares[i] = l * l;
  }
  boxMean(means, width, height, half, 4);
  boxMean(squares, width, height, half, 1);
  const out = blankOf(p.data);
  const corners = [
    [-half, -half],
    [half, -half],
    [-half, half],
    [half, half],
  ];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let best = 0;
      let least = Number.POSITIVE_INFINITY;
      for (const [ox, oy] of corners) {
        const qx = Math.min(width - 1, Math.max(0, x + ox));
        const qy = Math.min(height - 1, Math.max(0, y + oy));
        const q = qy * width + qx;
        const mean = means[q * 4 + 3];
        const variance = squares[q] - mean * mean;
        if (variance < least) {
          least = variance;
          best = q;
        }
      }
      const o = (y * width + x) * 4;
      out[o] = means[best * 4];
      out[o + 1] = means[best * 4 + 1];
      out[o + 2] = means[best * 4 + 2];
      out[o + 3] = p.data[o + 3];
    }
  }
  return out;
}

/** Only the detail finer than `radius` pixels, on mid gray. */
export function highPass(p: Picture, radius: number): Uint8ClampedArray {
  const blurred = new Float32Array(p.data);
  boxBlur(blurred, p.width, p.height, Math.max(0.3, radius), 4);
  const out = new Uint8ClampedArray(p.data.length);
  for (let i = 0; i < out.length; i += 4) {
    for (let c = 0; c < 3; c++)
      out[i + c] = 128 + p.data[i + c] - blurred[i + c];
    out[i + 3] = p.data[i + 3];
  }
  return out;
}

/**
 * Each channel's rank in the square `radius` round each pixel: `0.5` the
 * median, `0` the minimum, `1` the maximum. On bytes, a running histogram
 * per row; on floats, the window's values put in order at each pixel
 * (exact, and slow: the GPU engine ranks on the GPU, `render/gpu/math/rank.ts`,
 * and floats here are for checks).
 */
export function rankFilter<T extends Levels>(
  p: LevelPicture<T>,
  radius: number,
  rank: number,
): T {
  const { width, height } = p;
  const r = Math.max(1, Math.round(radius));
  const out = blankOf(p.data);
  const side = 2 * r + 1;
  const target = Math.min(side * side - 1, Math.floor(rank * side * side));
  if (p.data instanceof Float32Array) {
    const window = new Float32Array(side * side);
    for (let c = 0; c < 3; c++) {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let k = 0;
          for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              window[k++] = p.data[indexAt(p, x + dx, y + dy) + c];
            }
          }
          window.sort();
          out[(y * width + x) * 4 + c] = window[target];
        }
      }
    }
  } else {
    const histogram = new Uint32Array(256);
    for (let c = 0; c < 3; c++) {
      for (let y = 0; y < height; y++) {
        histogram.fill(0);
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            histogram[p.data[indexAt(p, dx, y + dy) + c]]++;
          }
        }
        for (let x = 0; x < width; x++) {
          let seen = 0;
          let v = 0;
          while (v < 255 && seen + histogram[v] <= target)
            seen += histogram[v++];
          out[(y * width + x) * 4 + c] = v;
          if (x + 1 < width) {
            for (let dy = -r; dy <= r; dy++) {
              histogram[p.data[indexAt(p, x - r, y + dy) + c]]--;
              histogram[p.data[indexAt(p, x + r + 1, y + dy) + c]]++;
            }
          }
        }
      }
    }
  }
  for (let i = 3; i < out.length; i += 4) out[i] = p.data[i];
  return out;
}

/**
 * Specks and scratches cleared: where a pixel differs from its
 * neighbourhood's median by more than `threshold` (0–255), it takes the
 * median; elsewhere it stays.
 */
export function dustAndScratches(
  p: Picture,
  radius: number,
  threshold: number,
): Uint8ClampedArray {
  const median = rankFilter(p, radius, 0.5);
  const out = Uint8ClampedArray.from(p.data);
  for (let i = 0; i < out.length; i += 4) {
    const differs =
      Math.abs(p.data[i] - median[i]) +
        Math.abs(p.data[i + 1] - median[i + 1]) +
        Math.abs(p.data[i + 2] - median[i + 2]) >
      threshold * 3;
    if (differs) {
      out[i] = median[i];
      out[i + 1] = median[i + 1];
      out[i + 2] = median[i + 2];
    }
  }
  return out;
}

/** Edges stronger than this (Sobel on brightness, 0–255 a step) stay sharp in Despeckle. */
export const SPECKLE_EDGE = 40;

/**
 * Photoshop's Despeckle: finds the edges (where brightness changes
 * sharply) and smooths everything else with a 3 × 3 median, which clears
 * specks and noise and keeps detail.
 */
export function despeckle(p: Picture): Uint8ClampedArray {
  const { data, width, height } = p;
  const median = rankFilter(p, 1, 0.5);
  const out = Uint8ClampedArray.from(data);
  const lum = new Float32Array(width * height);
  for (let i = 0; i < lum.length; i++) {
    lum[i] =
      0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }
  const at = (x: number, y: number) =>
    lum[
      Math.min(height - 1, Math.max(0, y)) * width +
        Math.min(width - 1, Math.max(0, x))
    ];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gx =
        at(x + 1, y - 1) +
        2 * at(x + 1, y) +
        at(x + 1, y + 1) -
        at(x - 1, y - 1) -
        2 * at(x - 1, y) -
        at(x - 1, y + 1);
      const gy =
        at(x - 1, y + 1) +
        2 * at(x, y + 1) +
        at(x + 1, y + 1) -
        at(x - 1, y - 1) -
        2 * at(x, y - 1) -
        at(x + 1, y - 1);
      // Sobel's sum is four steps wide.
      if (Math.hypot(gx, gy) / 4 > SPECKLE_EDGE) continue;
      const i = (y * width + x) * 4;
      out[i] = median[i];
      out[i + 1] = median[i + 1];
      out[i + 2] = median[i + 2];
    }
  }
  return out;
}

export const DIFFUSE_MODES = ['normal', 'darken', 'lighten'] as const;
export type DiffuseMode = (typeof DIFFUSE_MODES)[number];

/**
 * Each pixel shuffled with a neighbour up to `radius` away, as if seen
 * through frosted glass; `darken` takes only darker ones, `lighten` only
 * lighter ones.
 */
export function diffuse<T extends Levels>(
  p: LevelPicture<T>,
  mode: DiffuseMode,
  radius: number,
): T {
  const out = copyOf(p.data);
  const r = Math.max(1, radius);
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const q = (y * p.width + x) * 4;
      const from = indexAt(
        p,
        Math.round(x + (hash(x, y, 11) * 2 - 1) * r),
        Math.round(y + (hash(x, y, 12) * 2 - 1) * r),
      );
      const darker = luma(p.data, from) < luma(p.data, q);
      if (mode === 'darken' && !darker) continue;
      if (mode === 'lighten' && darker) continue;
      out[q] = p.data[from];
      out[q + 1] = p.data[from + 1];
      out[q + 2] = p.data[from + 2];
    }
  }
  return out;
}

export const WIND_METHODS = ['wind', 'blast', 'stagger'] as const;
export type WindMethod = (typeof WIND_METHODS)[number];

/**
 * Streaks blown from the bright edges along each row: `from` the left
 * they trail to the right. Wind's are short, Blast's long, Stagger's of
 * any length; `length` pixels is Wind's.
 */
export function wind(
  p: Picture,
  method: WindMethod,
  from: 'left' | 'right',
  length: number,
): Uint8ClampedArray {
  const out = Uint8ClampedArray.from(p.data);
  const base = Math.max(2, length) * (method === 'blast' ? 3 : 1);
  const step = from === 'left' ? 1 : -1;
  for (let y = 0; y < p.height; y++) {
    let carry = -1;
    let left = 0;
    let span = 1;
    for (let k = 0; k < p.width; k++) {
      const x = from === 'left' ? k : p.width - 1 - k;
      const q = (y * p.width + x) * 4;
      if (carry >= 0 && left > 0 && luma(p.data, carry) > luma(p.data, q)) {
        const share = left / span;
        for (let c = 0; c < 3; c++) {
          out[q + c] =
            p.data[q + c] + (p.data[carry + c] - p.data[q + c]) * share;
        }
        left--;
        continue;
      }
      // An edge where it gets lighter: a new streak from here.
      const before = indexAt(p, x - step, y);
      if (luma(p.data, q) - luma(p.data, before) > 16) {
        carry = q;
        span =
          method === 'stagger'
            ? Math.max(2, Math.round(base * (0.25 + 1.5 * hash(x, y, 13))))
            : base;
        left = span;
      } else left = Math.max(0, left - 1);
    }
  }
  return out;
}

export const TILE_FILLS = ['background', 'inverse', 'unaltered'] as const;
export type TileFill = (typeof TILE_FILLS)[number];

/**
 * The picture cut into `count` tiles across its shorter side, each moved
 * up to `offset` (0–100 % of a tile) its own way; the gaps `background`,
 * the picture inverted, or the picture as it was.
 */
export function tiles(
  p: Picture,
  count: number,
  offset: number,
  fill: TileFill,
  background: readonly [number, number, number],
): Uint8ClampedArray {
  const { width, height, data } = p;
  const size = Math.max(1, Math.min(width, height) / Math.max(1, count));
  const shift = (size * Math.min(100, Math.max(0, offset))) / 100;
  const out = new Uint8ClampedArray(data.length);
  for (let q = 0; q < data.length; q += 4) {
    if (fill === 'background') {
      out[q] = background[0];
      out[q + 1] = background[1];
      out[q + 2] = background[2];
    } else if (fill === 'inverse') {
      out[q] = 255 - data[q];
      out[q + 1] = 255 - data[q + 1];
      out[q + 2] = 255 - data[q + 2];
    } else {
      out[q] = data[q];
      out[q + 1] = data[q + 1];
      out[q + 2] = data[q + 2];
    }
    out[q + 3] = data[q + 3];
  }
  const columns = Math.ceil(width / size);
  const rows = Math.ceil(height / size);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const dx = Math.round((hash(i, j, 21) * 2 - 1) * shift);
      const dy = Math.round((hash(i, j, 22) * 2 - 1) * shift);
      const x0 = Math.round(i * size);
      const y0 = Math.round(j * size);
      const x1 = Math.min(width, Math.round((i + 1) * size));
      const y1 = Math.min(height, Math.round((j + 1) * size));
      for (let y = y0; y < y1; y++) {
        const ty = y + dy;
        if (ty < 0 || ty >= height) continue;
        for (let x = x0; x < x1; x++) {
          const tx = x + dx;
          if (tx < 0 || tx >= width) continue;
          const s = (y * width + x) * 4;
          const t = (ty * width + tx) * 4;
          out[t] = data[s];
          out[t + 1] = data[s + 1];
          out[t + 2] = data[s + 2];
          out[t + 3] = data[s + 3];
        }
      }
    }
  }
  return out;
}

/**
 * Lines where each channel crosses `level` (0–255), as a contour map
 * draws them, on white: on the pixels above it (`upper`) or below it
 * (`lower`).
 */
export function traceContour(
  p: Picture,
  level: number,
  edge: 'upper' | 'lower',
): Uint8ClampedArray {
  const out = Uint8ClampedArray.from(p.data);
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const q = (y * p.width + x) * 4;
      const right = indexAt(p, x + 1, y);
      const below = indexAt(p, x, y + 1);
      const left = indexAt(p, x - 1, y);
      const above = indexAt(p, x, y - 1);
      for (let c = 0; c < 3; c++) {
        const on = p.data[q + c] > level;
        const mine = edge === 'upper' ? on : !on;
        const crosses = [right, below, left, above].some(
          (n) => p.data[n + c] > level !== on,
        );
        out[q + c] = mine && crosses ? 0 : 255;
      }
    }
  }
  return out;
}
