/*
 * Depth Range: a depth model's map of a picture, made the picture's own
 * scale (0 its nearest, 100 its farthest), and the part of it between two
 * depths, fading out on each side. Plain arithmetic, no canvas.
 */

/** Depth 0–100 on a `width` × `height` grid over the picture. */
export type DepthMap = { width: number; height: number; data: Float32Array };

/** The share of the picture at each end left out when the scale is set, so a few odd pixels don't stretch it. */
const ENDS = 0.01;

/**
 * A depth model's relative disparity (larger is nearer, any scale) as
 * depth 0–100 of this picture: 0 its nearest, 100 its farthest.
 */
export function normalizeDepth(disparity: Float32Array): Float32Array {
  const count = disparity.length;
  const out = new Float32Array(count);
  if (!count) return out;
  const sorted = Float32Array.from(disparity).sort();
  const near = sorted[Math.min(count - 1, Math.floor((1 - ENDS) * count))];
  const far = sorted[Math.floor(ENDS * count)];
  const span = near - far;
  if (!(span > 1e-6)) return out;
  for (let i = 0; i < count; i++) {
    const depth = ((near - disparity[i]) / span) * 100;
    out[i] = depth < 0 ? 0 : depth > 100 ? 100 : depth;
  }
  return out;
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
