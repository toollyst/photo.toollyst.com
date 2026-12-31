import { polylineOf } from '../core/path/path-walk';
import type { PathData } from '../core/path/vector-path';
import type { Planes } from './planes';

/*
 * Photoshop's Blur Gallery › Path Blur: motion that follows lines drawn on
 * the picture, as a pan along a curving road. Each pixel moves the way of
 * the lines near it (their ways weighed by nearness, so between two lines
 * the motion turns from one to the other) and is smeared along that flow,
 * following it as it bends. Pure: numbers in, numbers out.
 */

/** The flow is worked out on a grid this many pixels apart, then eased between. */
const GRID = 8;

/**
 * The way (a unit vector) the picture moves at each grid point, from the
 * paths (0–1 of the picture). Each subpath counts with its nearest point's
 * way, weighed by the inverse square of the distance.
 */
export function flowField(
  width: number,
  height: number,
  paths: PathData,
): { dx: Float32Array; dy: Float32Array; columns: number; rows: number } {
  const columns = Math.ceil(width / GRID) + 1;
  const rows = Math.ceil(height / GRID) + 1;
  const dx = new Float32Array(columns * rows);
  const dy = new Float32Array(columns * rows);
  const lines = paths
    .map((subpath) =>
      polylineOf(subpath, (point) => ({
        x: point.x * width,
        y: point.y * height,
      })),
    )
    .filter((line) => line !== null);
  if (!lines.length) return { dx, dy, columns, rows };
  const short = Math.min(width, height);
  const near = (short * 0.002) ** 2;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const x = Math.min(width, i * GRID);
      const y = Math.min(height, j * GRID);
      let sx = 0;
      let sy = 0;
      for (const { xs, ys } of lines) {
        let best = Number.POSITIVE_INFINITY;
        let ux = 0;
        let uy = 0;
        for (let k = 0; k + 1 < xs.length; k++) {
          const ax = xs[k];
          const ay = ys[k];
          const vx = xs[k + 1] - ax;
          const vy = ys[k + 1] - ay;
          const length2 = vx * vx + vy * vy;
          if (!length2) continue;
          const t = Math.min(
            1,
            Math.max(0, ((x - ax) * vx + (y - ay) * vy) / length2),
          );
          const d = (ax + vx * t - x) ** 2 + (ay + vy * t - y) ** 2;
          if (d < best) {
            best = d;
            const length = Math.sqrt(length2);
            ux = vx / length;
            uy = vy / length;
          }
        }
        const w = 1 / Math.max(near, best);
        sx += ux * w;
        sy += uy * w;
      }
      const length = Math.hypot(sx, sy) || 1;
      dx[j * columns + i] = sx / length;
      dy[j * columns + i] = sy / length;
    }
  }
  return { dx, dy, columns, rows };
}

/**
 * `planes` smeared `distance` pixels along the paths' flow: from the pixel
 * back against it (the motion's trail), or half each way when `centered`.
 * Each step follows the flow where it has come to.
 */
export function pathBlur(
  planes: Planes,
  paths: PathData,
  distance: number,
  centered: boolean,
): Planes {
  const { width, height, data } = planes;
  if (distance < 1) return planes;
  const flow = flowField(width, height, paths);
  const wayAt = (x: number, y: number) => {
    const gx = Math.min(flow.columns - 1.001, Math.max(0, x / GRID));
    const gy = Math.min(flow.rows - 1.001, Math.max(0, y / GRID));
    const i = Math.floor(gx);
    const j = Math.floor(gy);
    const ax = gx - i;
    const ay = gy - j;
    const a = j * flow.columns + i;
    const b = a + 1;
    const c = a + flow.columns;
    const d = c + 1;
    const mix = (f: Float32Array) =>
      (f[a] * (1 - ax) + f[b] * ax) * (1 - ay) +
      (f[c] * (1 - ax) + f[d] * ax) * ay;
    return [mix(flow.dx), mix(flow.dy)];
  };
  const channels = data.length / (width * height);
  const out = new Float32Array(data.length);
  const steps = Math.min(32, Math.ceil(distance));
  const step = distance / steps;
  const sum = new Float64Array(channels);
  const read = (x: number, y: number, weight: number) => {
    const fx = Math.min(width - 1, Math.max(0, x));
    const fy = Math.min(height - 1, Math.max(0, y));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(width - 1, x0 + 1);
    const y1 = Math.min(height - 1, y0 + 1);
    const ax = fx - x0;
    const ay = fy - y0;
    for (let c = 0; c < channels; c++) {
      const top =
        data[(y0 * width + x0) * channels + c] * (1 - ax) +
        data[(y0 * width + x1) * channels + c] * ax;
      const bottom =
        data[(y1 * width + x0) * channels + c] * (1 - ax) +
        data[(y1 * width + x1) * channels + c] * ax;
      sum[c] += (top + (bottom - top) * ay) * weight;
    }
  };
  /** Walks `count` steps from (x, y) with (`sign` 1) or against the flow. */
  const walk = (x: number, y: number, count: number, sign: number) => {
    let px = x;
    let py = y;
    for (let s = 0; s < count; s++) {
      const [ux, uy] = wayAt(px, py);
      px += ux * step * sign;
      py += uy * step * sign;
      read(px, py, 1);
    }
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      sum.fill(0);
      read(x, y, 1);
      let taps = 1;
      if (centered) {
        const half = Math.round(steps / 2);
        walk(x, y, half, 1);
        walk(x, y, half, -1);
        taps += half * 2;
      } else {
        walk(x, y, steps, -1);
        taps += steps;
      }
      const q = (y * width + x) * channels;
      for (let c = 0; c < channels; c++) out[q + c] = sum[c] / taps;
    }
  }
  return { ...planes, data: out };
}
