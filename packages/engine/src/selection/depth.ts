/*
 * Depth Range: a depth model's map of a picture, made the picture's own
 * scale (0 its nearest, 100 its farthest), and the part of it between two
 * depths, fading out on each side. Plain arithmetic, no canvas.
 */

import { applyHomography, type Homography } from '../core/place/placement';
import type { Size } from '../core/types';

/** Depth 0–100 on a `width` × `height` grid over the picture. */
export type DepthMap = {
  width: number;
  height: number;
  data: Float32Array;
  /**
   * Where what is endlessly far would be on that scale: 100 under an open
   * sky, past it in a room, whose farthest wall is 100. None in a map kept
   * before this was.
   */
  endless?: number;
};

/** The share of the picture at each end left out when the scale is set, so a few odd pixels don't stretch it. */
const ENDS = 0.01;

/**
 * A depth model's relative disparity (larger is nearer, any scale) as
 * depth 0–100 of this picture: 0 its nearest, 100 its farthest.
 */
export const normalizeDepth = (disparity: Float32Array): Float32Array =>
  scaledDepth(disparity).data;

/** The same, and where what is endlessly far (no disparity) is on it. */
export function scaledDepth(
  disparity: Float32Array,
): Pick<DepthMap, 'data' | 'endless'> {
  const count = disparity.length;
  const data = new Float32Array(count);
  if (!count) return { data };
  const sorted = Float32Array.from(disparity).sort();
  const near = sorted[Math.min(count - 1, Math.floor((1 - ENDS) * count))];
  const far = sorted[Math.floor(ENDS * count)];
  const span = near - far;
  if (!(span > 1e-6)) return { data };
  for (let i = 0; i < count; i++) {
    const depth = ((near - disparity[i]) / span) * 100;
    data[i] = depth < 0 ? 0 : depth > 100 ? 100 : depth;
  }
  return { data, endless: Math.max(100, (near / span) * 100) };
}

/** A depth of the photo read between its cells, at `x`, `y` of them; its edge goes on past it. */
export function depthAt(
  { width, height, data }: DepthMap,
  x: number,
  y: number,
): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const left = Math.min(width - 1, Math.max(0, x0));
  const right = Math.min(width - 1, Math.max(0, x0 + 1));
  const top = Math.min(height - 1, Math.max(0, y0)) * width;
  const bottom = Math.min(height - 1, Math.max(0, y0 + 1)) * width;
  const [tx, ty] = [x - x0, y - y0];
  return (
    (data[top + left] * (1 - tx) + data[top + right] * tx) * (1 - ty) +
    (data[bottom + left] * (1 - tx) + data[bottom + right] * tx) * ty
  );
}

/** What a depth read on another canvas (`depthOn`) is where nothing of the photo is. */
export const NO_DEPTH = -1;

/**
 * The photo's depth as it lies on a canvas its crops and turns made of it,
 * on a grid of `size` over that: the photo's own scale, whatever of it is
 * left. `back`: from places (0–1) on the canvas to those on the photo; null
 * when it is as it was taken.
 */
export function depthOn(
  map: DepthMap,
  back: Homography | null,
  size: Size,
): DepthMap {
  if (!back) return map;
  const data = new Float32Array(size.width * size.height);
  for (let y = 0, p = 0; y < size.height; y++) {
    for (let x = 0; x < size.width; x++, p++) {
      const [u, v] = applyHomography(
        back,
        (x + 0.5) / size.width,
        (y + 0.5) / size.height,
      );
      data[p] =
        u < 0 || v < 0 || u > 1 || v > 1
          ? NO_DEPTH
          : depthAt(map, u * map.width - 0.5, v * map.height - 0.5);
    }
  }
  return { ...map, ...size, data };
}

const smoothstep = (t: number) => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};

/**
 * Where depth (0–100) is between `near` and `far`: fully in, fading out
 * over `feather` more depth on each side. One byte a cell.
 */
export function depthRange(
  depth: Float32Array,
  near: number,
  far: number,
  feather: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(depth.length);
  for (let i = 0; i < depth.length; i++) {
    const d = depth[i];
    const off = d < near ? near - d : d > far ? d - far : 0;
    out[i] =
      off === 0
        ? 255
        : feather > 0
          ? Math.round(255 * (1 - smoothstep(off / feather)))
          : 0;
  }
  return out;
}
