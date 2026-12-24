import { polylineOf } from '../core/path-walk';
import type { PathData } from '../core/vector-path';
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

/** Pieces, or boxes, to a box of a line's tree. */
const EACH = 4;

/**
 * A line's straight pieces, in boxes of four, those in boxes of four and so
 * on, so the piece nearest a place is found by looking only into the boxes
 * that may be nearer than the nearest so far. The boxes are in the order
 * they are looked into, each with where to go on when it is passed over.
 */
type Pieces = {
  /** Each piece: from where, which way, and its length squared. */
  ax: Float64Array;
  ay: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  length2: Float64Array;
  /** Each box's sides: left, top, right, bottom. */
  sides: Float64Array;
  /** The box after all of those inside it. */
  past: Int32Array;
  /** A box of pieces: its first and the one after its last (both 0: of boxes). */
  first: Int32Array;
  end: Int32Array;
};

/** The tree of the line through (`xs`, `ys`), pieces of no length left out; null when there are none. */
function piecesOf(xs: readonly number[], ys: readonly number[]): Pieces | null {
  const kept: number[] = [];
  for (let k = 0; k + 1 < xs.length; k++) {
    if ((xs[k + 1] - xs[k]) ** 2 + (ys[k + 1] - ys[k]) ** 2) kept.push(k);
  }
  if (!kept.length) return null;
  const of = (value: (k: number) => number) => Float64Array.from(kept, value);
  const boxes: { sides: number[]; past: number; first: number; end: number }[] =
    [];
  /** Adds the box of the pieces from `first` to `end` and those inside it, `size` pieces to each of these. */
  const add = (first: number, end: number, size: number) => {
    const box = { sides: [0, 0, 0, 0], past: 0, first: 0, end: 0 };
    boxes.push(box);
    const over = kept.slice(first, end).flatMap((k) => [k, k + 1]);
    const across = over.map((k) => xs[k]);
    const down = over.map((k) => ys[k]);
    box.sides = [
      Math.min(...across),
      Math.min(...down),
      Math.max(...across),
      Math.max(...down),
    ];
    if (end - first <= EACH) {
      box.first = first;
      box.end = end;
    } else {
      for (let at = first; at < end; at += size) {
        add(at, Math.min(end, at + size), size / EACH);
      }
    }
    box.past = boxes.length;
  };
  let size = EACH;
  while (size * EACH < kept.length) size *= EACH;
  add(0, kept.length, size);
  return {
    ax: of((k) => xs[k]),
    ay: of((k) => ys[k]),
    vx: of((k) => xs[k + 1] - xs[k]),
    vy: of((k) => ys[k + 1] - ys[k]),
    length2: of((k) => (xs[k + 1] - xs[k]) ** 2 + (ys[k + 1] - ys[k]) ** 2),
    sides: Float64Array.from(boxes.flatMap((box) => box.sides)),
    past: Int32Array.from(boxes, (box) => box.past),
    first: Int32Array.from(boxes, (box) => box.first),
    end: Int32Array.from(boxes, (box) => box.end),
  };
}

/** How far (`x`, `y`) is from the piece `k`, squared. */
function away(pieces: Pieces, k: number, x: number, y: number): number {
  const { ax, ay, vx, vy, length2 } = pieces;
  const t = Math.min(
    1,
    Math.max(0, ((x - ax[k]) * vx[k] + (y - ay[k]) * vy[k]) / length2[k]),
  );
  return (ax[k] + vx[k] * t - x) ** 2 + (ay[k] + vy[k] * t - y) ** 2;
}

/**
 * The piece nearest (`x`, `y`), the first of them where two are as near:
 * looked for from `guess`, which the nearer it is the fewer boxes are
 * looked into.
 */
function nearestPiece(
  pieces: Pieces,
  x: number,
  y: number,
  guess: number,
): { piece: number; away: number } {
  const { sides, past, first, end } = pieces;
  let piece = guess;
  let best = away(pieces, guess, x, y);
  for (let box = 0; box < past.length; ) {
    const s = box * 4;
    const dx = Math.max(sides[s] - x, 0, x - sides[s + 2]);
    const dy = Math.max(sides[s + 1] - y, 0, y - sides[s + 3]);
    // Past the nearest by more than either's rounding.
    if (dx * dx + dy * dy > best * (1 + 1e-9) + 1e-9) {
      box = past[box];
      continue;
    }
    for (let k = first[box]; k < end[box]; k++) {
      const d = away(pieces, k, x, y);
      if (d < best || (d === best && k < piece)) {
        best = d;
        piece = k;
      }
    }
    box++;
  }
  return { piece, away: best };
}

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
  const columns = Math.ceil(width / FLOW_GRID) + 1;
  const rows = Math.ceil(height / FLOW_GRID) + 1;
  const dx = new Float32Array(columns * rows);
  const dy = new Float32Array(columns * rows);
  const lines = paths.flatMap((subpath) => {
    const line = polylineOf(subpath, (point) => ({
      x: point.x * width,
      y: point.y * height,
    }));
    const pieces = line && piecesOf(line.xs, line.ys);
    // Each line's nearest piece to the point before.
    return pieces ? [{ pieces, piece: 0 }] : [];
  });
  if (!lines.length) return { dx, dy, columns, rows };
  const short = Math.min(width, height);
  const near = (short * 0.002) ** 2;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const x = Math.min(width, i * FLOW_GRID);
      const y = Math.min(height, j * FLOW_GRID);
      let sx = 0;
      let sy = 0;
      for (const line of lines) {
        const { pieces } = line;
        const found = nearestPiece(pieces, x, y, line.piece);
        const k = found.piece;
        line.piece = k;
        const length = Math.sqrt(pieces.length2[k]);
        const w = 1 / Math.max(near, found.away);
        sx += (pieces.vx[k] / length) * w;
        sy += (pieces.vy[k] / length) * w;
      }
      const length = Math.hypot(sx, sy) || 1;
      dx[j * columns + i] = sx / length;
      dy[j * columns + i] = sy / length;
    }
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
