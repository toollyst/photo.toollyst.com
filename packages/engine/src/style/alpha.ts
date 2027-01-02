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

/** The least of a shape (0–255) a pixel has any of it with: less is none in bytes. */
const LEAST = 0.5;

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
 * Where the nearest pixel with any of the shape in it is, for every pixel of
 * row `y`: into `found` its index in the picture, −1 when there is none.
 * `rowOf` holds the row of the nearest one in each pixel's own column.
 */
function nearestInRow(
  rowOf: Int32Array,
  width: number,
  y: number,
  hull: Int32Array,
  bounds: Float64Array,
  found: Int32Array,
) {
  const row = y * width;
  let k = -1;
  for (let q = 0; q < width; q++) {
    const up = rowOf[row + q] - y;
    if (rowOf[row + q] < 0) continue;
    const fq = up * up + q * q;
    let s = -FAR;
    while (k >= 0) {
      const p = hull[k];
      const down = rowOf[row + p] - y;
      s = (fq - (down * down + p * p)) / (2 * (q - p));
      if (s > bounds[k]) break;
      k--;
    }
    k++;
    hull[k] = q;
    bounds[k] = k ? s : -FAR;
  }
  const last = k;
  k = 0;
  for (let q = 0; q < width; q++) {
    while (k < last && bounds[k + 1] < q) k++;
    found[q] = last < 0 ? -1 : rowOf[row + hull[k]] * width + hull[k];
  }
}

/**
 * The shape grown by `radius` pixels all round (round corners), its edge
 * smooth, as Photoshop grows one: a pixel's own coverage says where in it
 * the edge runs, so the edge comes out where it is between the pixels, and
 * a soft edge is grown from where it ends, all of it solid.
 */
export function grow<D extends Levels>(
  alpha: Alpha<D>,
  radius: number,
): Alpha<D> {
  const data = copyOf(alpha.data);
  if (radius <= 0) return { ...alpha, data };
  const { data: from, width, height } = alpha;
  // The nearest row with any of it in each column: from above, then below.
  const rowOf = new Int32Array(width * height).fill(-1);
  for (let y = 0; y < height; y++) {
    for (let x = 0, i = y * width; x < width; x++, i++) {
      if (from[i] >= LEAST) rowOf[i] = y;
      else if (y) rowOf[i] = rowOf[i - width];
    }
  }
  for (let y = height - 2; y >= 0; y--) {
    for (let x = 0, i = y * width; x < width; x++, i++) {
      const below = rowOf[i + width];
      if (below >= 0 && (rowOf[i] < 0 || below - y < y - rowOf[i])) {
        rowOf[i] = below;
      }
    }
  }
  const hull = new Int32Array(width);
  const bounds = new Float64Array(width);
  const found = new Int32Array(width);
  for (let y = 0; y < height; y++) {
    nearestInRow(rowOf, width, y, hull, bounds, found);
    for (let x = 0, i = y * width; x < width; x++, i++) {
      if (data[i] >= 255 || found[x] < 0) continue;
      let atX = found[x] % width;
      let atY = (found[x] - atX) / width;
      const reachOf = (qx: number, qy: number) =>
        radius + from[qy * width + qx] / 255 - Math.hypot(qx - x, qy - y);
      let reach = reachOf(atX, atY);
      // None of it can reach further than one that is solid there.
      if (reach - from[found[x]] / 255 + 1 <= 0) continue;
      // The nearest has little of it, often: on to one that reaches further.
      for (let more = true; more && reach < 1; ) {
        more = false;
        const [cx, cy] = [atX, atY];
        for (let qy = Math.max(0, cy - 2); qy <= cy + 2 && qy < height; qy++) {
          for (let qx = Math.max(0, cx - 2); qx <= cx + 2 && qx < width; qx++) {
            if (from[qy * width + qx] < LEAST) continue;
            const other = reachOf(qx, qy);
            if (other <= reach + 1e-5) continue;
            [reach, atX, atY, more] = [other, qx, qy, true];
          }
        }
      }
      const level = Math.min(1, reach) * 255;
      if (level > data[i]) data[i] = level;
    }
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
