import { boxBlur, boxRadii } from '../core/pixels/box-blur';

/*
 * Photoshop's Decontaminate Colors (Select and Mask): along a soft mask's
 * edge, a layer's pixels still carry the background they were cut from (a
 * green halo in hair). Each partly shown pixel takes on the colors of the
 * fully shown ones nearest it, by how little of it shows. Pure: Vitest
 * checks it in Node.
 */

/** The first reach the colors are fetched from, % of the picture's shorter side. */
export const FIRST_REACH = 1;
/** The farthest, for a wide soft edge. */
export const LAST_REACH = 32;
/** How much of the mask (in levels) counts as fully shown. */
export const INSIDE = 250;
/** How much weight a reach must find for its colors to count. */
export const LEAST_WEIGHT = 1e-4;

/** Pixels a side of the squares worked out at once where they are few: what is read round them is as large. */
const TILE = 256;

/** The colors fully shown nearest to the pixels partly shown. */
export type NearColors = {
  /** Those pixels, as they lie in the picture; in no order. */
  at: Int32Array;
  /** Red, green and blue of each, 0–255. */
  colors: Float64Array;
};

/**
 * Fetches them: from a small reach, then from twice as far for what found
 * none, round where such pixels are and no more. `short`: the shorter side
 * of the whole picture, when this is a part of it.
 */
export function nearColors(
  rgba: Uint8Array | Uint8ClampedArray | Float32Array,
  mask: ArrayLike<number>,
  width: number,
  height: number,
  short = Math.min(width, height),
): NearColors {
  let left = new Int32Array(1024);
  let many = 0;
  for (let p = 0; p < width * height; p++) {
    if (!(mask[p] > 0 && mask[p] < INSIDE)) continue;
    if (many === left.length) {
      const more = new Int32Array(many * 2);
      more.set(left);
      left = more;
    }
    left[many++] = p;
  }
  left = left.slice(0, many);
  const at = new Int32Array(many);
  const colors = new Float64Array(many * 3);
  let found = 0;
  for (
    let reach = FIRST_REACH;
    reach <= LAST_REACH && left.length;
    reach *= 2
  ) {
    const sigma = Math.max(1, (reach / 100) * short);
    const room = boxRadii(sigma).reduce((sum, radius) => sum + radius, 0);
    let still = 0;
    for (const those of byTiles(left, width, height, room)) {
      // The box round these, and all that is fetched from round it.
      let [x0, y0, x1, y1] = [width, height, 0, 0];
      for (const p of those) {
        const x = p % width;
        const y = (p - x) / width;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      x0 = Math.max(0, x0 - room);
      y0 = Math.max(0, y0 - room);
      const wide = Math.min(width, x1 + room + 1) - x0;
      const high = Math.min(height, y1 + room + 1) - y0;
      /** A channel of what is fully shown there (3: how much shows), spread. */
      const spread = (channel: number) => {
        const out = new Float32Array(wide * high);
        for (let y = 0, o = 0; y < high; y++) {
          let p = (y + y0) * width + x0;
          for (let x = 0; x < wide; x++, p++, o++) {
            if (mask[p] < INSIDE) continue;
            const weight = rgba[p * 4 + 3] / 255;
            out[o] = channel === 3 ? weight : rgba[p * 4 + channel] * weight;
          }
        }
        boxBlur(out, wide, high, sigma, 1);
        return out;
      };
      const placeOf = (p: number) => {
        const x = p % width;
        return ((p - x) / width - y0) * wide + x - x0;
      };
      const weights = spread(3);
      const first = found;
      const own = new Float64Array(those.length);
      for (const p of those) {
        const weight = weights[placeOf(p)];
        // Written over what was read: there are never more of them.
        if (weight < LEAST_WEIGHT) left[still++] = p;
        else {
          own[found - first] = weight;
          at[found++] = p;
        }
      }
      for (let c = 0; c < 3 && found > first; c++) {
        const sums = spread(c);
        for (let k = first; k < found; k++) {
          colors[k * 3 + c] = sums[placeOf(at[k])] / own[k - first];
        }
      }
    }
    left = left.slice(0, still);
  }
  return { at: at.slice(0, found), colors: colors.slice(0, found * 3) };
}

/** Pixels by the squares they lie in, or all together where that is less to read. */
function byTiles(
  left: Int32Array,
  width: number,
  height: number,
  room: number,
): Int32Array[] {
  const side = Math.max(TILE, room);
  const across = Math.ceil(width / side);
  const counts = new Int32Array(across * Math.ceil(height / side) + 1);
  const tileOf = (p: number) => {
    const x = p % width;
    return Math.floor((p - x) / width / side) * across + Math.floor(x / side);
  };
  for (const p of left) counts[tileOf(p) + 1]++;
  const tiles = counts.reduce((sum, count) => sum + (count ? 1 : 0), 0);
  if (tiles * (side + 2 * room) ** 2 > width * height) return [left.slice()];
  for (let k = 1; k < counts.length; k++) counts[k] += counts[k - 1];
  const ends = counts.slice();
  const sorted = new Int32Array(left.length);
  for (const p of left) sorted[ends[tileOf(p)]++] = p;
  const out: Int32Array[] = [];
  for (let k = 1; k < counts.length; k++) {
    if (counts[k] > counts[k - 1]) {
      out.push(sorted.subarray(counts[k - 1], counts[k]));
    }
  }
  return out;
}

/** Puts them on: `rgba` in place, `amount` (0–100) of the way times how little of each pixel shows. */
export function recolored(
  rgba: Uint8Array | Uint8ClampedArray | Float32Array,
  mask: ArrayLike<number>,
  { at, colors }: NearColors,
  amount: number,
): void {
  const strength = Math.max(0, Math.min(100, amount)) / 100;
  for (let k = 0; k < at.length; k++) {
    const p = at[k];
    const t = strength * (1 - mask[p] / 255);
    for (let c = 0; c < 3; c++) {
      const near = colors[k * 3 + c];
      rgba[p * 4 + c] = rgba[p * 4 + c] + (near - rgba[p * 4 + c]) * t;
    }
  }
}

/**
 * `rgba` (straight, not premultiplied) recolored in place where `mask`
 * (one level a pixel, 255 shown) is between none and all: toward the mean
 * color of the nearest pixels the mask shows fully, `amount` (0–100) of
 * the way times how little shows. Its alpha is left as it is. Bytes are
 * rounded; levels in floats (the exact result the GPU's
 * `decontaminatedPicture` is checked against) are not.
 */
export function decontaminate(
  rgba: Uint8ClampedArray | Float32Array,
  mask: ArrayLike<number>,
  width: number,
  height: number,
  amount: number,
): void {
  if (!(amount > 0)) return;
  recolored(rgba, mask, nearColors(rgba, mask, width, height), amount);
}
