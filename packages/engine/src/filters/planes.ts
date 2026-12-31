/*
 * Pictures as floats for filters that move and mix pixels: RGBA with the
 * color premultiplied by alpha (so a see-through edge doesn't darken what
 * it is mixed with), read anywhere with clamped bilinear sampling. Pure.
 */

import { byteOfLinear, LINEAR_OF_BYTE } from '../core/color/color-space';
import type { Levels } from './levels';

/** RGBA floats, 0–255, color premultiplied by alpha; `width` × `height`. */
export type Planes = { width: number; height: number; data: Float32Array };

/**
 * Levels as premultiplied floats; in linear light when `linear` (bytes
 * only). Floats (levels, `levels.ts`) are taken as they are.
 */
export function toPlanes(
  data: Levels,
  width: number,
  height: number,
  linear = false,
): Planes {
  if (linear && !(data instanceof Uint8ClampedArray)) {
    throw new Error('Planes in linear light are made from bytes.');
  }
  const out = new Float32Array(data.length);
  // A loop each: one that reads both ways is slow at either.
  if (linear) {
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] / 255;
      out[i] = LINEAR_OF_BYTE[data[i]] * 255 * a;
      out[i + 1] = LINEAR_OF_BYTE[data[i + 1]] * 255 * a;
      out[i + 2] = LINEAR_OF_BYTE[data[i + 2]] * 255 * a;
      out[i + 3] = data[i + 3];
    }
  } else {
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] / 255;
      out[i] = data[i] * a;
      out[i + 1] = data[i + 1] * a;
      out[i + 2] = data[i + 2] * a;
      out[i + 3] = data[i + 3];
    }
  }
  return { width, height, data: out };
}

/**
 * Back to levels, into `data`: bytes round, floats keep all of it (not in
 * linear light).
 */
export function fromPlanes(planes: Planes, data: Levels, linear = false): void {
  if (linear && !(data instanceof Uint8ClampedArray)) {
    throw new Error('Planes in linear light go back to bytes.');
  }
  const from = planes.data;
  for (let i = 0; i < data.length; i += 4) {
    const a = from[i + 3];
    data[i + 3] = a;
    if (a <= 0) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      continue;
    }
    if (linear) {
      data[i] = byteOfLinear((from[i] * 255) / a / 255);
      data[i + 1] = byteOfLinear((from[i + 1] * 255) / a / 255);
      data[i + 2] = byteOfLinear((from[i + 2] * 255) / a / 255);
    } else {
      data[i] = (from[i] * 255) / a;
      data[i + 1] = (from[i + 1] * 255) / a;
      data[i + 2] = (from[i + 2] * 255) / a;
    }
  }
}

/**
 * The four channels at (x, y), in pixel centers' coordinates, mixed from
 * the four nearest pixels, edges held; written into `out` at `o`.
 */
export function sampleInto(
  planes: Planes,
  x: number,
  y: number,
  out: Float32Array,
  o: number,
): void {
  const { width, height, data } = planes;
  const fx = Math.min(width - 1, Math.max(0, x));
  const fy = Math.min(height - 1, Math.max(0, y));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const a = (y0 * width + x0) * 4;
  const b = (y0 * width + x1) * 4;
  const c = (y1 * width + x0) * 4;
  const d = (y1 * width + x1) * 4;
  for (let k = 0; k < 4; k++) {
    const top = data[a + k] + (data[b + k] - data[a + k]) * tx;
    const bottom = data[c + k] + (data[d + k] - data[c + k]) * tx;
    out[o + k] = top + (bottom - top) * ty;
  }
}

/**
 * Each pixel the mean of the picture read at `map(x, y, +1)` and
 * `map(x, y, −1)`: one doubling step of the blurs that average a picture
 * with moved copies of itself.
 */
export function meanOfTwo(
  planes: Planes,
  map: (x: number, y: number, sign: 1 | -1) => [number, number],
): Planes {
  const { width, height } = planes;
  const out = new Float32Array(planes.data.length);
  const a = new Float32Array(4);
  const b = new Float32Array(4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [ax, ay] = map(x, y, 1);
      const [bx, by] = map(x, y, -1);
      sampleInto(planes, ax, ay, a, 0);
      sampleInto(planes, bx, by, b, 0);
      const o = (y * width + x) * 4;
      for (let k = 0; k < 4; k++) out[o + k] = (a[k] + b[k]) / 2;
    }
  }
  return { width, height, data: out };
}
