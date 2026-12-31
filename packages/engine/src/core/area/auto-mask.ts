import { labOf } from '../color/color-space';
import type { Pixels } from '../color/palette';

/*
 * Lightroom's Auto Mask, Photoshop's Background Eraser and Color
 * Replacement tool: a stroke that reaches only what is like the color
 * under the brush as it passes (or where it began), so it stops at edges.
 * Pure: pixels and the stroke's line in, how much of each pixel it keeps
 * out.
 */

/** The tolerance a stroke takes when it asks for no other (ΔE). */
export const AUTO_MASK_TOLERANCE = 25;

/** A box of whole pixels. */
export type PixelBox = { x: number; y: number; width: number; height: number };

/** A color (Lab and alpha 0–100) from a 3 × 3 patch round a pixel, kept inside the picture. */
function patchColor({ width, height, data }: Pixels, cx: number, cy: number) {
  const sum = [0, 0, 0, 0];
  let n = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = Math.min(width - 1, Math.max(0, Math.round(cx) + dx));
      const y = Math.min(height - 1, Math.max(0, Math.round(cy) + dy));
      const i = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) sum[c] += data[i + c];
      n++;
    }
  }
  const [L, a, b] = labOf(sum[0] / n, sum[1] / n, sum[2] / n);
  return [L, a, b, (sum[3] / n / 255) * 100];
}

/** Where the brush's middle was, every `step` pixels along the line and at its end (x, y pairs). */
function along(points: readonly number[], step: number): number[] {
  const out = [points[0], points[1]];
  let left = step;
  for (let i = 2; i + 1 < points.length; i += 2) {
    const [x0, y0, x1, y1] = [
      points[i - 2],
      points[i - 1],
      points[i],
      points[i + 1],
    ];
    const length = Math.hypot(x1 - x0, y1 - y0);
    let at = left;
    while (at <= length) {
      out.push(x0 + ((x1 - x0) * at) / length, y0 + ((y1 - y0) * at) / length);
      at += step;
    }
    left = at - length;
  }
  // And where it ends.
  const n = points.length - (points.length % 2);
  if (n > 2) out.push(points[n - 2], points[n - 1]);
  return out;
}

/**
 * How much of each pixel of `box` (row by row) a stroke along `points`
 * (pixels, x, y pairs) of brush `radius` keeps on `picture`: 1 where the
 * color is within half the `tolerance` (ΔE, Lab, alpha counted too) of the
 * color under the brush's middle near it, none past the tolerance, eased
 * between. `once`: every pixel against where the stroke began.
 * `contiguous`: only what joins the brush's path through kept pixels
 * (Photoshop's Limits: Contiguous), not a like color past an edge.
 */
export function autoMaskWeights(
  picture: Pixels,
  box: PixelBox,
  points: readonly number[],
  radius: number,
  tolerance = AUTO_MASK_TOLERANCE,
  once = false,
  contiguous = false,
): Float32Array {
  const { width: w, height: h } = box;
  const weights = new Float32Array(w * h);
  if (w <= 0 || h <= 0 || points.length < 2) return weights;
  const lab = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = ((box.y + y) * picture.width + box.x + x) * 4;
      const [L, a, b] = labOf(
        picture.data[i],
        picture.data[i + 1],
        picture.data[i + 2],
      );
      const k = (y * w + x) * 4;
      lab[k] = L;
      lab[k + 1] = a;
      lab[k + 2] = b;
      lab[k + 3] = (picture.data[i + 3] / 255) * 100;
    }
  }
  const full = Math.max(1, tolerance);
  const sure = full / 2;
  const keep = (k: number, color: number[]) => {
    const d = Math.hypot(
      lab[k * 4] - color[0],
      lab[k * 4 + 1] - color[1],
      lab[k * 4 + 2] - color[2],
      lab[k * 4 + 3] - color[3],
    );
    if (d <= sure) return 1;
    if (d >= full) return 0;
    const t = (d - sure) / (full - sure);
    return 1 - t * t * (3 - 2 * t);
  };
  if (once) {
    const color = patchColor(picture, points[0], points[1]);
    for (let k = 0; k < w * h; k++) weights[k] = keep(k, color);
    return contiguous ? joined(weights, box, along(points, 1)) : weights;
  }
  const reach = Math.max(1, radius);
  const middles = along(points, Math.max(1, reach / 2));
  for (let m = 0; m + 1 < middles.length; m += 2) {
    const cx = middles[m];
    const cy = middles[m + 1];
    const color = patchColor(picture, cx, cy);
    const x0 = Math.max(0, Math.floor(cx - reach - box.x));
    const x1 = Math.min(w - 1, Math.ceil(cx + reach - box.x));
    const y0 = Math.max(0, Math.floor(cy - reach - box.y));
    const y1 = Math.min(h - 1, Math.ceil(cy + reach - box.y));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + box.x + 0.5 - cx;
        const dy = y + box.y + 0.5 - cy;
        if (dx * dx + dy * dy > reach * reach) continue;
        const k = y * w + x;
        if (weights[k] < 1) weights[k] = Math.max(weights[k], keep(k, color));
      }
    }
  }
  return contiguous ? joined(weights, box, along(points, 1)) : weights;
}

/** `weights` kept only where they join (4 ways) a kept pixel under the path (x, y pairs). */
function joined(weights: Float32Array, box: PixelBox, path: readonly number[]) {
  const { width: w, height: h } = box;
  const reached = new Uint8Array(w * h);
  const queue: number[] = [];
  const reach = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const k = y * w + x;
    if (reached[k] || weights[k] <= 0) return;
    reached[k] = 1;
    queue.push(k);
  };
  for (let m = 0; m + 1 < path.length; m += 2) {
    reach(Math.floor(path[m] - box.x), Math.floor(path[m + 1] - box.y));
  }
  for (let q = 0; q < queue.length; q++) {
    const x = queue[q] % w;
    const y = (queue[q] - x) / w;
    reach(x - 1, y);
    reach(x + 1, y);
    reach(x, y - 1);
    reach(x, y + 1);
  }
  for (let k = 0; k < w * h; k++) if (!reached[k]) weights[k] = 0;
  return weights;
}
