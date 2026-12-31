import { boxBlur } from '../core/pixels/box-blur';
import { type Alpha, grow, shrink } from '../style/alpha';

/*
 * Photoshop's Select › Modify and Grow / Similar, on a selection drawn as
 * an alpha channel (one byte a pixel): expand, contract, border, smooth,
 * and the pixels whose colors are like the selected ones. Pure: each
 * returns new bytes.
 */

export { grow as expand, shrink as contract };

/** A band `width` pixels wide along the selection's edge, half each side. */
export function border(alpha: Alpha, width: number): Alpha {
  const half = Math.max(0.5, width / 2);
  const outer = grow(alpha, half);
  const inner = shrink(alpha, half);
  const data = new Uint8ClampedArray(alpha.data.length);
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.max(0, outer.data[i] - inner.data[i]);
  }
  // A border is soft, as Photoshop's is.
  boxBlur(data, alpha.width, alpha.height, Math.max(0.5, half / 4), 1);
  return { ...alpha, data };
}

/**
 * Specks and nicks `radius` pixels across cleared and corners rounded: each
 * pixel goes with most of its neighbourhood, its edge kept one pixel soft.
 */
export function smooth(alpha: Alpha, radius: number): Alpha {
  const data = new Uint8ClampedArray(alpha.data);
  if (radius < 0.5) return { ...alpha, data };
  boxBlur(data, alpha.width, alpha.height, radius / 2, 1);
  for (let i = 0; i < data.length; i++) {
    data[i] = (data[i] - 127.5) * 6 + 127.5;
  }
  return { ...alpha, data };
}

/** Colors in 32 steps a channel: a 32³ grid of which ones are in. */
const STEP = 8;
const SIDE = 256 / STEP;
const binOf = (r: number, g: number, b: number) =>
  ((r >> 3) * SIDE + (g >> 3)) * SIDE + (b >> 3);

/**
 * The colors of the selected pixels (at least half selected), each widened
 * by `tolerance` (0–255) on every channel, as the magic wand compares.
 */
function colorsOf(
  alpha: Alpha,
  pixels: Uint8ClampedArray,
  tolerance: number,
): Uint8Array {
  let grid = new Uint8Array(SIDE * SIDE * SIDE);
  for (let p = 0; p < alpha.data.length; p++) {
    if (alpha.data[p] < 128) continue;
    const i = p * 4;
    grid[binOf(pixels[i], pixels[i + 1], pixels[i + 2])] = 1;
  }
  const reach = Math.ceil(tolerance / STEP);
  // Widen along each axis in turn (a box, as per-channel tolerance is).
  for (let axis = 0; axis < 3 && reach > 0; axis++) {
    const stride = axis === 0 ? SIDE * SIDE : axis === 1 ? SIDE : 1;
    const out = new Uint8Array(grid.length);
    for (let bin = 0; bin < grid.length; bin++) {
      if (!grid[bin]) continue;
      const at = Math.floor(bin / stride) % SIDE;
      for (let d = -reach; d <= reach; d++) {
        const to = at + d;
        if (to >= 0 && to < SIDE) out[bin + d * stride] = 1;
      }
    }
    grid = out;
  }
  return grid;
}

/**
 * Grow (`contiguous`): the selection with every pixel joined to it whose
 * color is like a selected one. Similar: every such pixel in the picture.
 * `pixels` is the picture's RGBA, the selection's size.
 */
export function similar(
  alpha: Alpha,
  pixels: Uint8ClampedArray,
  tolerance: number,
  contiguous: boolean,
): Alpha {
  const { width, height } = alpha;
  const grid = colorsOf(alpha, pixels, tolerance);
  const like = (p: number) =>
    grid[binOf(pixels[p * 4], pixels[p * 4 + 1], pixels[p * 4 + 2])] === 1;
  const data = new Uint8ClampedArray(alpha.data);
  const count = width * height;
  if (!contiguous) {
    for (let p = 0; p < count; p++) if (like(p)) data[p] = 255;
    return { ...alpha, data };
  }
  // A flood fill out from the selection, four ways.
  const stack = new Int32Array(count);
  const seen = new Uint8Array(count);
  let top = 0;
  for (let p = 0; p < count; p++) {
    if (alpha.data[p] >= 128) {
      seen[p] = 1;
      stack[top++] = p;
    }
  }
  while (top) {
    const p = stack[--top];
    const x = p % width;
    const next = [
      x > 0 ? p - 1 : -1,
      x < width - 1 ? p + 1 : -1,
      p >= width ? p - width : -1,
      p + width < count ? p + width : -1,
    ];
    for (const q of next) {
      if (q < 0 || seen[q]) continue;
      seen[q] = 1;
      if (!like(q)) continue;
      data[q] = 255;
      stack[top++] = q;
    }
  }
  return { ...alpha, data };
}
