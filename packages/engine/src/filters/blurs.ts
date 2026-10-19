/*
 * Photoshop's blurs besides the Gaussian: box, motion (along a line),
 * radial spin and zoom (round a center), surface (smooths flat parts and
 * keeps edges) and lens (a six-bladed iris in linear light, with bright
 * spots blooming like real out-of-focus highlights). Motion, spin and zoom
 * average the picture with moved copies of itself, doubling the reach each
 * pass, so a long blur costs a few passes, not a long kernel. Pure, on
 * premultiplied float planes.
 */

import { boxMean } from '../core/box-blur';
import { guidedFilter } from '../retouch/guided-filter';
import { meanOfTwo, type Planes } from './planes';

/** Passes so the last doubling moves under a pixel. */
const passesFor = (reach: number) =>
  reach <= 1 ? 1 : Math.ceil(Math.log2(reach)) + 1;

/** The mean of each box `radius` pixels round, every channel. */
export function boxBlurPlanes(planes: Planes, radius: number): Planes {
  const data = Float32Array.from(planes.data);
  boxMean(
    data,
    planes.width,
    planes.height,
    Math.max(1, Math.round(radius)),
    4,
  );
  return { ...planes, data };
}

/**
 * Smeared along a line `length` pixels long at `angle` degrees (0 is
 * across, counter-clockwise as Photoshop measures it).
 */
export function motionBlur(
  planes: Planes,
  angle: number,
  length: number,
): Planes {
  if (length < 1) return planes;
  const rad = (angle * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = -Math.sin(rad);
  const passes = passesFor(length);
  let out = planes;
  // Taps `length / 2^passes` apart, doubling each pass.
  let step = length / 2 ** passes;
  for (let p = 0; p < passes; p++) {
    const half = step / 2;
    out = meanOfTwo(out, (x, y, s) => [x + s * ux * half, y + s * uy * half]);
    step *= 2;
  }
  return out;
}

/** Turned about (cx, cy) through `angle` degrees in all, both ways evenly. */
export function spinBlur(
  planes: Planes,
  cx: number,
  cy: number,
  angle: number,
): Planes {
  const total = (Math.abs(angle) * Math.PI) / 180;
  if (!total) return planes;
  const { width, height } = planes;
  const far = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy));
  const passes = passesFor(far * total);
  let out = planes;
  let step = total / 2 ** passes;
  for (let p = 0; p < passes; p++) {
    const cos = Math.cos(step / 2);
    const sin = Math.sin(step / 2);
    out = meanOfTwo(out, (x, y, s) => {
      const dx = x - cx;
      const dy = y - cy;
      return [cx + dx * cos - s * dy * sin, cy + s * dx * sin + dy * cos];
    });
    step *= 2;
  }
  return out;
}

/**
 * Streaked toward (cx, cy), as if zooming while the shutter is open:
 * copies from `1/amount` to `amount` times the size, evenly in scale.
 */
export function zoomBlur(
  planes: Planes,
  cx: number,
  cy: number,
  amount: number,
): Planes {
  if (amount <= 1) return planes;
  const { width, height } = planes;
  const far = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy));
  const total = Math.log(amount);
  const passes = passesFor(far * (amount - 1));
  let out = planes;
  let step = total / 2 ** passes;
  for (let p = 0; p < passes; p++) {
    const grow = Math.exp(step / 2);
    out = meanOfTwo(out, (x, y, s) => {
      const k = s > 0 ? grow : 1 / grow;
      return [cx + (x - cx) * k, cy + (y - cy) * k];
    });
    step *= 2;
  }
  return out;
}

/**
 * Smoothed where the picture is even and kept at edges: each channel
 * guided by itself, flattening differences under `threshold` (0–255).
 */
export function surfaceBlur(
  planes: Planes,
  radius: number,
  threshold: number,
): Planes {
  const { width, height } = planes;
  const count = width * height;
  const r = Math.max(1, Math.round(radius));
  const eps = (Math.max(1, threshold) / 255) ** 2;
  const data = Float32Array.from(planes.data);
  for (let c = 0; c < 3; c++) {
    const plane = new Float32Array(count);
    for (let p = 0; p < count; p++) plane[p] = planes.data[p * 4 + c] / 255;
    const [smooth] = guidedFilter(plane, [plane], width, height, r, eps);
    for (let p = 0; p < count; p++) data[p * 4 + c] = smooth[p] * 255;
  }
  return { ...planes, data };
}

/**
 * Out of focus through a six-bladed iris `radius` pixels round: three
 * line blurs 60° apart make a hexagon. Pixels brighter than `threshold`
 * (0–255, in linear light the planes should be) bloom by `brightness`
 * (0–100), as specular highlights do through a real lens.
 */
export function lensBlur(
  planes: Planes,
  radius: number,
  brightness: number,
  threshold: number,
): Planes {
  if (radius < 1) return planes;
  let data = planes.data;
  const gain = 1 + (brightness / 100) * 9;
  if (brightness > 0) {
    data = Float32Array.from(data);
    const level = threshold;
    for (let i = 0; i < data.length; i += 4) {
      const y = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      if (y >= level && data[i + 3] > 0) {
        // Boost by how far over the level, up to `gain`.
        const over = Math.min(1, (y - level) / Math.max(1, 255 - level) + 0.2);
        const k = 1 + (gain - 1) * over;
        data[i] *= k;
        data[i + 1] *= k;
        data[i + 2] *= k;
      }
    }
  }
  let out: Planes = { ...planes, data };
  // Each side of the hexagon is a line as long as the iris is wide.
  for (const angle of [0, 60, 120]) out = motionBlur(out, angle, radius);
  return out;
}
