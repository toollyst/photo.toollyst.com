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
export const FLOW_GRID = 8;

/** A block of the grid this many points a side or fewer is found point by point. */
const SMALL_BLOCK = 8;

/** A line's straight pieces: each from where, which way, and its length squared. */
type Pieces = {
  ax: Float64Array;
  ay: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  length2: Float64Array;
};

/** The pieces of the line through (`xs`, `ys`), those of no length left out. */
function piecesOf(xs: readonly number[], ys: readonly number[]): Pieces {
  const kept: number[] = [];
  for (let k = 0; k + 1 < xs.length; k++) {
    if ((xs[k + 1] - xs[k]) ** 2 + (ys[k + 1] - ys[k]) ** 2) kept.push(k);
  }
  const of = (value: (k: number) => number) => Float64Array.from(kept, value);
  return {
    ax: of((k) => xs[k]),
    ay: of((k) => ys[k]),
    vx: of((k) => xs[k + 1] - xs[k]),
    vy: of((k) => ys[k + 1] - ys[k]),
    length2: of((k) => (xs[k + 1] - xs[k]) ** 2 + (ys[k + 1] - ys[k]) ** 2),
  };
}

/** How far along the piece `k` (0–1) its point nearest (`x`, `y`) is. */
function along(
  { ax, ay, vx, vy, length2 }: Pieces,
  k: number,
  x: number,
  y: number,
): number {
  const t = ((x - ax[k]) * vx[k] + (y - ay[k]) * vy[k]) / length2[k];
  return Math.min(1, Math.max(0, t));
}

/**
 * How far (`x`, `y`) is from each of the pieces `left`, squared, into `far`;
 * where in `left` the nearest is, the first of them where two are as near.
 */
function measure(
  pieces: Pieces,
  left: readonly number[],
  x: number,
  y: number,
  far: Float64Array,
): number {
  const { ax, ay, vx, vy } = pieces;
  let nearest = 0;
  let best = Number.POSITIVE_INFINITY;
  for (let p = 0; p < left.length; p++) {
    const k = left[p];
    const t = along(pieces, k, x, y);
    const d = (ax[k] + vx[k] * t - x) ** 2 + (ay[k] + vy[k] * t - y) ** 2;
    far[p] = d;
    if (d < best) {
      best = d;
      nearest = p;
    }
  }
  return nearest;
}

/**
 * Those of the pieces `left` that may be the nearest somewhere between four
 * corners. How much farther one point is than another, both squared, changes
 * evenly from place to place: a piece farther from every corner than some
 * point of the line is so from everywhere between them, and is never the
 * nearest there. The points tried are the line's nearest to each corner.
 */
function nearestBetween(
  pieces: Pieces,
  left: readonly number[],
  corners: readonly (readonly [number, number])[],
  far: readonly Float64Array[],
): number[] {
  const { ax, ay, vx, vy } = pieces;
  // How far each point tried is from each corner, by more than rounding.
  const reach = new Float64Array(16);
  corners.forEach(([x, y], c) => {
    const k = left[measure(pieces, left, x, y, far[c])];
    const t = along(pieces, k, x, y);
    const px = ax[k] + vx[k] * t;
    const py = ay[k] + vy[k] * t;
    corners.forEach(([u, v], o) => {
      reach[c * 4 + o] = ((px - u) ** 2 + (py - v) ** 2) * (1 + 1e-9) + 1e-9;
    });
  });
  const [a, b, c, d] = far;
  const kept: number[] = [];
  for (let p = 0; p < left.length; p++) {
    let out = false;
    for (let m = 0; m < 16 && !out; m += 4) {
      out =
        a[p] > reach[m] &&
        b[p] > reach[m + 1] &&
        c[p] > reach[m + 2] &&
        d[p] > reach[m + 3];
    }
    if (!out) kept.push(left[p]);
  }
  return kept;
}

/**
 * The way (a unit vector) the picture moves at each grid point, from the
 * paths (0–1 of the picture). Each subpath counts with its nearest point's
 * way, weighed by the inverse square of the distance. A line's nearest
 * pieces are found by halving the grid, block by block, each looking only
 * at the pieces that may be the nearest somewhere in it.
 */
export function flowField(
  width: number,
  height: number,
  paths: PathData,
): { dx: Float32Array; dy: Float32Array; columns: number; rows: number } {
  const columns = Math.ceil(width / FLOW_GRID) + 1;
  const rows = Math.ceil(height / FLOW_GRID) + 1;
  const near = (Math.min(width, height) * 0.002) ** 2;
  const xOf = (i: number) => Math.min(width, i * FLOW_GRID);
  const yOf = (j: number) => Math.min(height, j * FLOW_GRID);
  const sx = new Float64Array(columns * rows);
  const sy = new Float64Array(columns * rows);
  for (const subpath of paths) {
    const line = polylineOf(subpath, (point) => ({
      x: point.x * width,
      y: point.y * height,
    }));
    if (!line) continue;
    const pieces = piecesOf(line.xs, line.ys);
    const { vx, vy, length2 } = pieces;
    const far = [0, 1, 2, 3].map(() => new Float64Array(vx.length));
    /** Adds the line's way to the points from (`i0`, `j0`) up to (`i1`, `j1`), its nearest there among `given`. */
    const add = (
      given: readonly number[],
      i0: number,
      j0: number,
      i1: number,
      j1: number,
    ) => {
      const [x0, y0, x1, y1] = [xOf(i0), yOf(j0), xOf(i1 - 1), yOf(j1 - 1)];
      const corners = [
        [x0, y0],
        [x1, y0],
        [x0, y1],
        [x1, y1],
      ] as const;
      const left =
        given.length > 1 ? nearestBetween(pieces, given, corners, far) : given;
      const wide = i1 - i0 > SMALL_BLOCK;
      const tall = j1 - j0 > SMALL_BLOCK;
      if (left.length > 1 && (wide || tall)) {
        const i = wide ? (i0 + i1) >> 1 : i1;
        const j = tall ? (j0 + j1) >> 1 : j1;
        add(left, i0, j0, i, j);
        if (wide) add(left, i, j0, i1, j);
        if (tall) add(left, i0, j, i, j1);
        if (wide && tall) add(left, i, j, i1, j1);
        return;
      }
      for (let j = j0; j < j1; j++) {
        for (let i = i0; i < i1; i++) {
          const p = measure(pieces, left, xOf(i), yOf(j), far[0]);
          const k = left[p];
          const length = Math.sqrt(length2[k]);
          const w = 1 / Math.max(near, far[0][p]);
          sx[j * columns + i] += (vx[k] / length) * w;
          sy[j * columns + i] += (vy[k] / length) * w;
        }
      }
    };
    if (vx.length) add(Array.from(vx.keys()), 0, 0, columns, rows);
  }
  const dx = new Float32Array(columns * rows);
  const dy = new Float32Array(columns * rows);
  for (let i = 0; i < dx.length; i++) {
    const length = Math.hypot(sx[i], sy[i]) || 1;
    dx[i] = sx[i] / length;
    dy[i] = sy[i] / length;
  }
  return { dx, dy, columns, rows };
}

/** How a smear `distance` pixels long is walked: steps each way (one way, unless `centered`), and how far each goes. */
export function pathSteps(distance: number, centered: boolean) {
  const steps = Math.min(32, Math.ceil(distance));
  return {
    steps: centered ? Math.round(steps / 2) : steps,
    step: distance / steps,
  };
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
    const gx = Math.min(flow.columns - 1.001, Math.max(0, x / FLOW_GRID));
    const gy = Math.min(flow.rows - 1.001, Math.max(0, y / FLOW_GRID));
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
  const { steps, step } = pathSteps(distance, centered);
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
        walk(x, y, steps, 1);
        walk(x, y, steps, -1);
        taps += steps * 2;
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
