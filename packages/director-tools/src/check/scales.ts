// What the measures that compare a part of a picture with its
// surroundings (detail.ts, noise.ts, lines.ts, tells.ts) are made of: the
// picture's lightness and channels as numbers, blurred, split into the
// sizes of what it shows, its gradient, and the pixels round a part. Pure.
//
// What every measure takes: RGBA pixels, 8 bits a channel, the values as
// stored (sRGB), on the picture's own pixel grid. Grain, noise and the
// JPEG grid live at single pixels and a resize wipes them, so a measure is
// given a crop of the original at its own resolution, never a smaller
// copy. Pixels under half opaque (alpha below 128) are left out, as
// `qualityOf` leaves them. What comes with the picture (the picture
// before, a part, kinds) is its size, or the measure says so as a problem.

import { boxBlur, type Pixels } from '@photo/engine';

/** Which pixels: above 127 in, one byte a pixel of the picture. */
export type Mask = Uint8Array;

/** Why a measure could not be taken from what it was given. */
export type MeasureProblem = { problem: string };

export const isMeasureProblem = (value: unknown): value is MeasureProblem =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as MeasureProblem).problem === 'string';

/** A problem when something given with the picture is not its size. */
export function sizeProblem(
  picture: Pixels,
  given: Record<string, Pixels | ArrayLike<number> | undefined>,
): MeasureProblem | null {
  const { width, height } = picture;
  for (const [name, value] of Object.entries(given)) {
    if (value === undefined) continue;
    const fits =
      'width' in value
        ? value.width === width && value.height === height
        : value.length === width * height;
    if (!fits) return { problem: `${name} is not the picture's size` };
  }
  return null;
}

/** Which pixels count: at least half opaque. */
export function opaque({ width, height, data }: Pixels): Mask {
  const out = new Uint8Array(width * height);
  for (let p = 0; p < out.length; p++) out[p] = data[p * 4 + 3] >= 128 ? 1 : 0;
  return out;
}

/**
 * The pixels whose 3 × 3 neighbourhood is all opaque and unclipped (no
 * channel at 0 or 255): where noise and the grid's steps can be read. A
 * clipped channel holds no noise, so it would read as cleaned.
 */
export function readable({ width, height, data }: Pixels): Mask {
  const bad = new Uint8Array(width * height);
  for (let p = 0; p < bad.length; p++) {
    const i = p * 4;
    if (data[i + 3] < 128) bad[p] = 1;
    for (let c = 0; c < 3; c++) {
      if (data[i + c] === 0 || data[i + c] === 255) bad[p] = 1;
    }
  }
  const out = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      let ok = 1;
      for (let dy = -1; dy <= 1 && ok; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (bad[p + dy * width + dx]) {
            ok = 0;
            break;
          }
        }
      }
      out[p] = ok;
    }
  }
  return out;
}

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

/**
 * A copy blurred like a Gaussian of `sigma` pixels (the engine's three box
 * blurs), its edges held. With `seen`, only the pixels in it are averaged
 * (each blurred value over the blurred share of them): what is not seen
 * adds nothing, so a transparent pixel's leftover color makes no edge.
 */
export function blur(
  values: Float32Array,
  width: number,
  height: number,
  sigma: number,
  seen?: Mask,
): Float32Array {
  const out = Float32Array.from(values);
  if (!seen || seen.every(Boolean)) {
    boxBlur(out, width, height, sigma, 1);
    return out;
  }
  const share = Float32Array.from(seen);
  for (let p = 0; p < out.length; p++) out[p] *= share[p];
  boxBlur(out, width, height, sigma, 1);
  boxBlur(share, width, height, sigma, 1);
  for (let p = 0; p < out.length; p++) {
    out[p] = share[p] > 1e-6 ? out[p] / share[p] : values[p];
  }
  return out;
}

/**
 * How much of the picture's lightness is of each size, per pixel: `fine`
 * the grain (the picture less a 1 px blur), `middle` clumps and twigs a
 * few pixels across (a 2 px blur less an 8 px one). Both as magnitudes,
 * of the `seen` pixels only.
 */
export function bands(
  light: Float32Array,
  width: number,
  height: number,
  seen?: Mask,
) {
  const b1 = blur(light, width, height, 1, seen);
  const b2 = blur(light, width, height, 2, seen);
  const b8 = blur(light, width, height, 8, seen);
  const fine = new Float32Array(width * height);
  const middle = new Float32Array(width * height);
  for (let p = 0; p < width * height; p++) {
    fine[p] = Math.abs(light[p] - b1[p]);
    middle[p] = Math.abs(b2[p] - b8[p]);
  }
  return { fine, middle };
}

/**
 * A value's gradient at (x, y), by Sobel (per pixel): `values` holds
 * `stride` numbers a pixel and the first is read. (x, y) is not on the
 * picture's edge.
 */
export function sobelAt(
  values: Float32Array,
  width: number,
  x: number,
  y: number,
  stride = 1,
): [number, number] {
  const v = (dx: number, dy: number) =>
    values[((y + dy) * width + x + dx) * stride];
  const gx =
    (v(1, -1) + 2 * v(1, 0) + v(1, 1) - v(-1, -1) - 2 * v(-1, 0) - v(-1, 1)) /
    8;
  const gy =
    (v(-1, 1) + 2 * v(0, 1) + v(1, 1) - v(-1, -1) - 2 * v(0, -1) - v(1, -1)) /
    8;
  return [gx, gy];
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
