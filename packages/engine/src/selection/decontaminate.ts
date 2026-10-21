import { boxBlur } from '../core/box-blur';

/*
 * Photoshop's Decontaminate Colors (Select and Mask): along a soft mask's
 * edge, a layer's pixels still carry the background they were cut from (a
 * green halo in hair). Each partly shown pixel takes on the colors of the
 * fully shown ones nearest it, by how little of it shows. Pure: Vitest
 * checks it in Node.
 */

/** The first reach the colors are fetched from, % of the picture's shorter side. */
const FIRST_REACH = 1;
/** The farthest, for a wide soft edge. */
const LAST_REACH = 32;
/** How much of the mask counts as fully shown. */
const INSIDE = 250;

/**
 * `rgba` (straight, not premultiplied) recolored in place where `mask`
 * (one byte a pixel, 255 shown) is between none and all: toward the mean
 * color of the nearest pixels the mask shows fully, `amount` (0–100) of
 * the way times how little shows. Nearest: fetched from a small reach,
 * then from twice as far for what found none. Its alpha is left as it is.
 */
export function decontaminate(
  rgba: Uint8ClampedArray,
  mask: Uint8ClampedArray,
  width: number,
  height: number,
  amount: number,
): void {
  const strength = Math.max(0, Math.min(100, amount)) / 100;
  if (!strength) return;
  const count = width * height;
  let left: number[] = [];
  for (let p = 0; p < count; p++) {
    if (mask[p] > 0 && mask[p] < INSIDE) left.push(p);
  }
  if (!left.length) return;
  const inside = new Float32Array(count * 4);
  for (let p = 0; p < count; p++) {
    if (mask[p] < INSIDE) continue;
    const weight = rgba[p * 4 + 3] / 255;
    inside[p * 4] = rgba[p * 4] * weight;
    inside[p * 4 + 1] = rgba[p * 4 + 1] * weight;
    inside[p * 4 + 2] = rgba[p * 4 + 2] * weight;
    inside[p * 4 + 3] = weight;
  }
  const short = Math.min(width, height);
  const sums = new Float32Array(count * 4);
  for (
    let reach = FIRST_REACH;
    reach <= LAST_REACH && left.length;
    reach *= 2
  ) {
    sums.set(inside);
    boxBlur(sums, width, height, Math.max(1, (reach / 100) * short));
    const still: number[] = [];
    for (const p of left) {
      const weight = sums[p * 4 + 3];
      if (weight < 1e-4) {
        still.push(p);
        continue;
      }
      const t = strength * (1 - mask[p] / 255);
      for (let c = 0; c < 3; c++) {
        const near = sums[p * 4 + c] / weight;
        rgba[p * 4 + c] = rgba[p * 4 + c] + (near - rgba[p * 4 + c]) * t;
      }
    }
    left = still;
  }
}
