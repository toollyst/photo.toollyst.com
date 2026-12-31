import { boxBlur } from '../core/pixels/box-blur';

/*
 * Plain arithmetic on an alpha channel (one value a pixel, 0–255, `width`
 * × `height`), for layer styles: grown, shrunk, blurred, shifted,
 * inverted. Bytes, as the 8-bit engine keeps it; or floats, unrounded,
 * for the exact result the GPU engine is measured against. Every function
 * returns new values of the same kind and leaves its input alone.
 */

/** An alpha channel's values: bytes, or floats on the same 0–255 scale. */
export type Levels = Uint8ClampedArray | Float32Array;

export type Alpha<D extends Levels = Uint8ClampedArray> = {
  data: D;
  width: number;
  height: number;
};

/** Values of the same kind as `like`, `length` of them, all 0. */
export function blankLike<D extends Levels>(like: D, length: number): D {
  return (
    like instanceof Float32Array
      ? new Float32Array(length)
      : new Uint8ClampedArray(length)
  ) as D;
}

/** Whether the values are floats (unrounded), not bytes. */
export const isFloat = (data: Levels): data is Float32Array =>
  data instanceof Float32Array;

/** A copy of `data`, of its kind. */
const copyOf = <D extends Levels>(data: D): D => data.slice() as D;

const FAR = 1e20;

/**
 * Squared distances to the nearest zero of `f` along one line (in place),
 * by the lower envelope of parabolas (Felzenszwalb and Huttenlocher).
 */
function distanceLine(
  f: Float64Array,
  n: number,
  d: Float64Array,
  v: Int32Array,
  z: Float64Array,
) {
  let k = 0;
  v[0] = 0;
  z[0] = -FAR;
  z[1] = FAR;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = FAR;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
  for (let q = 0; q < n; q++) f[q] = d[q];
}

/** Each pixel's distance, in pixels, to the nearest one at least half opaque. */
export function distanceToShape({
  data,
  width,
  height,
}: Alpha<Levels>): Float64Array {
  const grid = new Float64Array(width * height);
  // Half opaque: 128 and up in bytes, from 127.5 in floats.
  for (let i = 0; i < grid.length; i++) grid[i] = data[i] >= 127.5 ? 0 : FAR;
  const most = Math.max(width, height);
  const line = new Float64Array(most);
  const d = new Float64Array(most);
  const v = new Int32Array(most);
  const z = new Float64Array(most + 1);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) line[y] = grid[y * width + x];
    distanceLine(line, height, d, v, z);
    for (let y = 0; y < height; y++) grid[y * width + x] = line[y];
  }
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) line[x] = grid[row + x];
    distanceLine(line, width, d, v, z);
    for (let x = 0; x < width; x++) grid[row + x] = Math.sqrt(line[x]);
  }
  return grid;
}

/**
 * The shape grown by `radius` pixels all round (round corners), its edge
 * smooth: a pixel is covered by how much of it the grown shape reaches.
 */
export function grow<D extends Levels>(
  alpha: Alpha<D>,
  radius: number,
): Alpha<D> {
  const data = copyOf(alpha.data);
  if (radius <= 0) return { ...alpha, data };
  const distance = distanceToShape(alpha);
  for (let i = 0; i < data.length; i++) {
    const reach = Math.min(1, Math.max(0, radius + 1 - distance[i])) * 255;
    if (reach > data[i]) data[i] = reach;
  }
  return { ...alpha, data };
}

/** Every pixel as clear as it was opaque. */
export function invert<D extends Levels>(alpha: Alpha<D>): Alpha<D> {
  const data = blankLike(alpha.data, alpha.data.length);
  for (let i = 0; i < data.length; i++) data[i] = 255 - alpha.data[i];
  return { ...alpha, data };
}

/** The shape shrunk by `radius` pixels: what is clear grown into it. */
export const shrink = <D extends Levels>(
  alpha: Alpha<D>,
  radius: number,
): Alpha<D> =>
  radius <= 0
    ? { ...alpha, data: copyOf(alpha.data) }
    : invert(grow(invert(alpha), radius));

/** Blurred like a Gaussian with `sigma` pixels. */
export function blur<D extends Levels>(
  alpha: Alpha<D>,
  sigma: number,
): Alpha<D> {
  const data = copyOf(alpha.data);
  boxBlur(data, alpha.width, alpha.height, sigma, 1);
  return { ...alpha, data };
}

/**
 * Moved by whole pixels `dx` right and `dy` down; what comes in from
 * outside is `fill`.
 */
export function shift<D extends Levels>(
  alpha: Alpha<D>,
  dx: number,
  dy: number,
  fill = 0,
): Alpha<D> {
  const { width, height } = alpha;
  const x0 = Math.round(dx);
  const y0 = Math.round(dy);
  const data = blankLike(alpha.data, width * height).fill(fill) as D;
  for (let y = 0; y < height; y++) {
    const from = y - y0;
    if (from < 0 || from >= height) continue;
    for (let x = 0; x < width; x++) {
      const across = x - x0;
      if (across < 0 || across >= width) continue;
      data[y * width + x] = alpha.data[from * width + across];
    }
  }
  return { ...alpha, data };
}
