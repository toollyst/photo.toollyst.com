/*
 * Photoshop's blurs besides the Gaussian: box, motion (along a line),
 * radial spin and zoom (round a center), surface (smooths flat parts and
 * keeps edges) and lens (through an iris in linear light, `aperture.ts`,
 * with bright spots blooming like real out-of-focus highlights). Motion, spin and zoom
 * average the picture with moved copies of itself, doubling the reach each
 * pass, so a long blur costs a few passes, not a long kernel. Pure, on
 * premultiplied float planes.
 */

import { boxMean } from '../core/pixels/box-blur';
import { guidedFilter } from '../retouch/guided-filter';
import { apertureBlur, type Iris, SIX_BLADES } from './aperture';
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
 * Where a pixel (x, y) reads one of its two copies: `a`·(x − cx, y − cy)
 * + (cx, cy) + `t`, `a` a 2 × 2 matrix row by row.
 */
export type Move = { a: [number, number, number, number]; t: [number, number] };

/** One doubling step of a smear: about (cx, cy), the copy each way. */
export type SmearStep = { cx: number; cy: number; plus: Move; minus: Move };

/** Where `move` takes (x, y) about (cx, cy). */
export function moved(
  { cx, cy }: SmearStep,
  { a, t }: Move,
  x: number,
  y: number,
): [number, number] {
  const dx = x - cx;
  const dy = y - cy;
  return [cx + a[0] * dx + a[1] * dy + t[0], cy + a[2] * dx + a[3] * dy + t[1]];
}

/** The picture through the steps, each the mean of its two moved copies. */
function smeared(planes: Planes, steps: readonly SmearStep[]): Planes {
  return steps.reduce(
    (out, step) =>
      meanOfTwo(out, (x, y, s) =>
        moved(step, s > 0 ? step.plus : step.minus, x, y),
      ),
    planes,
  );
}

const STILL: Move['a'] = [1, 0, 0, 1];

/**
 * The steps of a smear along a line `length` pixels long at `angle`
 * degrees (0 is across, counter-clockwise as Photoshop measures it): taps
 * `length / 2^passes` apart, doubling each pass. None under a pixel.
 */
export function motionSteps(angle: number, length: number): SmearStep[] {
  if (length < 1) return [];
  const rad = (angle * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = -Math.sin(rad);
  const passes = passesFor(length);
  let step = length / 2 ** passes;
  const steps: SmearStep[] = [];
  for (let p = 0; p < passes; p++) {
    const half = step / 2;
    steps.push({
      cx: 0,
      cy: 0,
      plus: { a: STILL, t: [ux * half, uy * half] },
      minus: { a: STILL, t: [-ux * half, -uy * half] },
    });
    step *= 2;
  }
  return steps;
}

/** The steps of a turn about (cx, cy) through `angle` degrees in all, both ways evenly. */
export function spinSteps(
  width: number,
  height: number,
  cx: number,
  cy: number,
  angle: number,
): SmearStep[] {
  const total = (Math.abs(angle) * Math.PI) / 180;
  if (!total) return [];
  const far = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy));
  const passes = passesFor(far * total);
  let step = total / 2 ** passes;
  const steps: SmearStep[] = [];
  for (let p = 0; p < passes; p++) {
    const cos = Math.cos(step / 2);
    const sin = Math.sin(step / 2);
    steps.push({
      cx,
      cy,
      plus: { a: [cos, -sin, sin, cos], t: [0, 0] },
      minus: { a: [cos, sin, -sin, cos], t: [0, 0] },
    });
    step *= 2;
  }
  return steps;
}

/**
 * The steps of a zoom toward (cx, cy): copies from `1/amount` to `amount`
 * times the size, evenly in scale.
 */
export function zoomSteps(
  width: number,
  height: number,
  cx: number,
  cy: number,
  amount: number,
): SmearStep[] {
  if (amount <= 1) return [];
  const far = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy));
  const total = Math.log(amount);
  const passes = passesFor(far * (amount - 1));
  let step = total / 2 ** passes;
  const steps: SmearStep[] = [];
  for (let p = 0; p < passes; p++) {
    const grow = Math.exp(step / 2);
    steps.push({
      cx,
      cy,
      plus: { a: [grow, 0, 0, grow], t: [0, 0] },
      minus: { a: [1 / grow, 0, 0, 1 / grow], t: [0, 0] },
    });
    step *= 2;
  }
  return steps;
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
  return smeared(planes, motionSteps(angle, length));
}

/** Turned about (cx, cy) through `angle` degrees in all, both ways evenly. */
export function spinBlur(
  planes: Planes,
  cx: number,
  cy: number,
  angle: number,
): Planes {
  return smeared(planes, spinSteps(planes.width, planes.height, cx, cy, angle));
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
  return smeared(
    planes,
    zoomSteps(planes.width, planes.height, cx, cy, amount),
  );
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
 * How many times brighter the brightest highlights are through an iris
 * `radius` pixels round at full size: `brightness` (0–100) of ten times
 * from a pixel on, none of it at half a pixel, where nothing is blurred,
 * so they don't light up at once as a slider passes it.
 */
export const highlightGain = (brightness: number, radius: number) =>
  1 + (brightness / 100) * 9 * Math.min(1, Math.max(0, (radius - 0.5) / 0.5));

/**
 * Out of focus through `iris` (a hexagon unless said), `radius` pixels from
 * its middle to a corner (`apertureBlur`). Pixels brighter than
 * `threshold` (0–255, in linear light the planes should be) bloom by
 * `brightness` (0–100), as specular highlights do through a real lens; on
 * a preview (`scale` below 1) as much as they do at full size.
 */
export function lensBlur(
  planes: Planes,
  radius: number,
  brightness: number,
  threshold: number,
  iris: Iris = SIX_BLADES,
  scale = 1,
): Planes {
  let data = planes.data;
  const gain = highlightGain(brightness, radius / scale);
  if (gain > 1) {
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
  if (data === planes.data && radius < 0.5) return planes;
  return apertureBlur({ ...planes, data }, radius, iris);
}

/**
 * Photoshop's Average: every pixel the picture's average color, alpha
 * kept (premultiplied, so see-through pixels count for less).
 */
export function averageBlur(planes: Planes): Planes {
  const { data } = planes;
  const sum = [0, 0, 0];
  let weight = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum[0] += data[i];
    sum[1] += data[i + 1];
    sum[2] += data[i + 2];
    weight += data[i + 3];
  }
  if (weight <= 0) return planes;
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    for (let c = 0; c < 3; c++) out[i + c] = (sum[c] / weight) * a;
    out[i + 3] = a;
  }
  return { ...planes, data: out };
}

/** Smart Blur's modes: the blur, its edges alone, or its edges on it. */
export const SMART_BLUR_MODES = ['normal', 'edges', 'overlay'] as const;
export type SmartBlurMode = (typeof SMART_BLUR_MODES)[number];

/** Smart Blur's sample spacing for its quality: every pixel up to this radius. */
const SMART_SAMPLES = { low: 3, medium: 5, high: 8 } as const;

/**
 * Photoshop's Smart Blur: each pixel the average of those within `radius`
 * whose brightness is within `threshold` (0–100, of 255) of its own, so
 * flat parts smooth and edges stay. Low quality samples the square more
 * sparsely. `edges` draws the edges (where a neighbour differs past the
 * threshold) white on black, `overlay` white on the blur.
 */
export function smartBlur(
  planes: Planes,
  radius: number,
  threshold: number,
  quality: keyof typeof SMART_SAMPLES,
  mode: SmartBlurMode,
): Planes {
  const { width, height, data } = planes;
  const r = Math.max(1, Math.round(radius));
  const step = Math.max(1, Math.round(r / SMART_SAMPLES[quality]));
  const limit = (Math.max(0.1, threshold) / 100) * 255;
  const lum = new Float32Array(width * height);
  for (let p = 0; p < lum.length; p++) {
    const a = data[p * 4 + 3];
    lum[p] =
      a > 0
        ? ((0.299 * data[p * 4] +
            0.587 * data[p * 4 + 1] +
            0.114 * data[p * 4 + 2]) *
            255) /
          a
        : 0;
  }
  const out = Float32Array.from(data);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const own = lum[p];
      let edge = false;
      if (mode !== 'normal') {
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ]) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          if (Math.abs(lum[ny * width + nx] - own) > limit) edge = true;
        }
      }
      const o = p * 4;
      if (mode === 'edges' || (mode === 'overlay' && edge)) {
        const v = mode === 'edges' && !edge ? 0 : data[o + 3];
        out[o] = v;
        out[o + 1] = v;
        out[o + 2] = v;
        continue;
      }
      let r0 = 0;
      let g0 = 0;
      let b0 = 0;
      let a0 = 0;
      for (let dy = -r; dy <= r; dy += step) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -r; dx <= r; dx += step) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const q = ny * width + nx;
          if (Math.abs(lum[q] - own) > limit) continue;
          r0 += data[q * 4];
          g0 += data[q * 4 + 1];
          b0 += data[q * 4 + 2];
          a0 += data[q * 4 + 3];
        }
      }
      if (a0 <= 0) continue;
      // The color the near pixels share, at this pixel's own alpha.
      const k = data[o + 3] / a0;
      out[o] = r0 * k;
      out[o + 1] = g0 * k;
      out[o + 2] = b0 * k;
    }
  }
  return { ...planes, data: out };
}
