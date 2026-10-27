// The picture's lightness and channels as numbers, blurred, split into the
// sizes of what it shows, and grown masks: what the measures that compare a
// part of a picture with its surroundings (detail.ts, noise.ts, lines.ts,
// tells.ts) are made of. Pure.

import type { Pixels } from '@photo/engine';

/** Which pixels: above 127 in, one byte a pixel of the picture. */
export type Mask = Uint8Array;

/** Lightness 0–1 per pixel (Rec. 709 weights on the values as stored). */
export function lightness({ width, height, data }: Pixels): Float32Array {
  const out = new Float32Array(width * height);
  for (let p = 0; p < width * height; p++) {
    out[p] =
      (0.2126 * data[p * 4] +
        0.7152 * data[p * 4 + 1] +
        0.0722 * data[p * 4 + 2]) /
      255;
  }
  return out;
}

/** One channel (0 red, 1 green, 2 blue) 0–1 per pixel. */
export function channel({ width, height, data }: Pixels, c: number) {
  const out = new Float32Array(width * height);
  for (let p = 0; p < width * height; p++) out[p] = data[p * 4 + c] / 255;
  return out;
}

/** Blurred by a Gaussian of `sigma` pixels, its edges held. */
export function blur(
  values: Float32Array,
  width: number,
  height: number,
  sigma: number,
): Float32Array {
  const reach = Math.max(1, Math.ceil(sigma * 3));
  const kernel = new Float32Array(reach * 2 + 1);
  let sum = 0;
  for (let i = -reach; i <= reach; i++) {
    kernel[i + reach] = Math.exp(-(i * i) / (2 * sigma * sigma));
    sum += kernel[i + reach];
  }
  for (let i = 0; i < kernel.length; i++) kernel[i] /= sum;
  const across = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = 0;
      for (let i = -reach; i <= reach; i++) {
        const sx = Math.min(width - 1, Math.max(0, x + i));
        v += values[y * width + sx] * kernel[i + reach];
      }
      across[y * width + x] = v;
    }
  }
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = 0;
      for (let i = -reach; i <= reach; i++) {
        const sy = Math.min(height - 1, Math.max(0, y + i));
        v += across[sy * width + x] * kernel[i + reach];
      }
      out[y * width + x] = v;
    }
  }
  return out;
}

/**
 * How much of the picture's lightness is of each size, per pixel: `fine`
 * the grain (the picture less a 1 px blur), `middle` clumps and twigs a
 * few pixels across (a 2 px blur less an 8 px one). Both as magnitudes.
 */
export function bands(light: Float32Array, width: number, height: number) {
  const b1 = blur(light, width, height, 1);
  const b2 = blur(light, width, height, 2);
  const b8 = blur(light, width, height, 8);
  const fine = new Float32Array(width * height);
  const middle = new Float32Array(width * height);
  for (let p = 0; p < width * height; p++) {
    fine[p] = Math.abs(light[p] - b1[p]);
    middle[p] = Math.abs(b2[p] - b8[p]);
  }
  return { fine, middle };
}

/** The mask grown by `reach` pixels every way (a square). */
export function grow(
  mask: Mask,
  width: number,
  height: number,
  reach: number,
): Mask {
  const across = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    let last = -Infinity;
    // The nearest in pixel to the left, then to the right.
    const near = new Float32Array(width).fill(Infinity);
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x] > 127) last = x;
      near[x] = x - last;
    }
    last = Infinity;
    for (let x = width - 1; x >= 0; x--) {
      if (mask[y * width + x] > 127) last = x;
      near[x] = Math.min(near[x], last - x);
      if (near[x] <= reach) across[y * width + x] = 255;
    }
  }
  const out = new Uint8Array(width * height);
  for (let x = 0; x < width; x++) {
    let last = -Infinity;
    const near = new Float32Array(height).fill(Infinity);
    for (let y = 0; y < height; y++) {
      if (across[y * width + x]) last = y;
      near[y] = y - last;
    }
    last = Infinity;
    for (let y = height - 1; y >= 0; y--) {
      if (across[y * width + x]) last = y;
      near[y] = Math.min(near[y], last - y);
      if (near[y] <= reach) out[y * width + x] = 255;
    }
  }
  return out;
}

/** The pixels just around a mask: within `reach` of it, not in it. */
export function ringOf(
  mask: Mask,
  width: number,
  height: number,
  reach: number,
): Mask {
  const grown = grow(mask, width, height, reach);
  for (let p = 0; p < width * height; p++) if (mask[p] > 127) grown[p] = 0;
  return grown;
}

/** The middle value of a list (0 when empty); the list is sorted in place. */
export function median(values: number[]): number {
  if (!values.length) return 0;
  values.sort((a, b) => a - b);
  const half = values.length >> 1;
  return values.length % 2
    ? values[half]
    : (values[half - 1] + values[half]) / 2;
}

/**
 * How far around a part is read for what surrounds it, in pixels: a
 * twentieth of the shorter side, at least 16.
 */
export const ringReach = (width: number, height: number) =>
  Math.max(16, Math.round(Math.min(width, height) / 20));
