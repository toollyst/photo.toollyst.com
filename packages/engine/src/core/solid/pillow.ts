import type { PathXY } from '../path/vector-path';
import type { Outline } from './outline';

/*
 * The height an inflated outline (filled even-odd) puffs to: as a sheet
 * held along the edge rises under even pressure (−∇²u = 1, u = 0 on the
 * edge), so a wide part rises higher than a narrow one and nothing has a
 * ridge. Over a circle the square root of it is half a ball, exactly.
 * Solved on a square grid whose steps next to the edge are as long as the
 * edge is far, so the edge is where the outline says and not on a cell.
 * Pure.
 */

/** How many cells an inflated object is cut in, at most. */
const CELLS = 220_000;
/** Cells across its longer side, and across a part of the usual width. */
const ACROSS = 200;
const THROUGH = 22;
/** A cell is never smaller than this, in pixels. */
const SMALLEST = 1.5;

export type Pillow = {
  left: number;
  top: number;
  cell: number;
  columns: number;
  rows: number;
  /** Whether a corner of the grid (columns + 1 a row) is inside. */
  inside: Uint8Array;
  /** u there, 0–1 (1 where it rises highest). */
  rise: Float64Array;
  /** Its slope there, by a pixel. */
  slopeX: Float64Array;
  slopeY: Float64Array;
};

/** Where the outlines cross each line of the grid, along it, in order. */
function crossings(
  outlines: readonly Outline[],
  lines: number,
  first: number,
  cell: number,
  across: 'x' | 'y',
): Float64Array[] {
  const along = across === 'x' ? 'y' : 'x';
  const found: number[][] = Array.from({ length: lines }, () => []);
  for (const { points } of outlines) {
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const [low, high] = a[along] < b[along] ? [a, b] : [b, a];
      // Half open, so a point on a line is crossed once.
      const from = Math.max(0, Math.ceil((low[along] - first) / cell));
      const to = Math.min(
        lines - 1,
        Math.ceil((high[along] - first) / cell) - 1,
      );
      for (let k = from; k <= to; k++) {
        const t =
          (first + k * cell - low[along]) / (high[along] - low[along] || 1);
        found[k].push(low[across] + (high[across] - low[across]) * t);
      }
    }
  }
  return found.map((row) => Float64Array.from(row).sort());
}

/** One grid's unknowns: each inside corner's weights to its four sides. */
type Level = {
  columns: number;
  rows: number;
  cell: number;
  inside: Uint8Array;
  /** Steps left, right, up, down, 0–1 of a cell; 1 when that corner is in. */
  steps: Float32Array;
  rise: Float64Array;
};

function levelOf(
  outlines: readonly Outline[],
  left: number,
  top: number,
  cell: number,
  columns: number,
  rows: number,
): Level {
  const w = columns + 1;
  const inside = new Uint8Array(w * (rows + 1));
  const steps = new Float32Array(w * (rows + 1) * 4).fill(1);
  const across = crossings(outlines, rows + 1, top, cell, 'x');
  const down = crossings(outlines, columns + 1, left, cell, 'y');
  for (let r = 0; r <= rows; r++) {
    const cuts = across[r];
    let k = 0;
    for (let c = 0; c <= columns; c++) {
      const x = left + c * cell;
      while (k < cuts.length && cuts[k] <= x) k++;
      const at = r * w + c;
      inside[at] = k & 1;
      const before = k > 0 ? (x - cuts[k - 1]) / cell : 1;
      const after = k < cuts.length ? (cuts[k] - x) / cell : 1;
      steps[at * 4] = Math.min(1, before);
      steps[at * 4 + 1] = Math.min(1, after);
    }
  }
  for (let c = 0; c <= columns; c++) {
    const cuts = down[c];
    let k = 0;
    for (let r = 0; r <= rows; r++) {
      const y = top + r * cell;
      while (k < cuts.length && cuts[k] <= y) k++;
      const at = r * w + c;
      const before = k > 0 ? (y - cuts[k - 1]) / cell : 1;
      const after = k < cuts.length ? (cuts[k] - y) / cell : 1;
      steps[at * 4 + 2] = Math.min(1, before);
      steps[at * 4 + 3] = Math.min(1, after);
    }
  }
  return {
    columns,
    rows,
    cell,
    inside,
    steps,
    rise: new Float64Array(w * (rows + 1)),
  };
}

/** The nearest a corner is let come to the edge, as a share of a cell. */
const NEAR = 0.02;

/** Closer to the edge than this, a corner's slope is read past it. */
const BESIDE = 0.4;

/**
 * How fast a curve rises at 0 that is 0 at −`a` and passes `one` at 1 and
 * `two` at 2.
 */
const pastEdge = (a: number, one: number, two: number) => {
  const first = one / (1 + a);
  const bend = (two - one - first) / (2 + a);
  return first + bend * (a - 1);
};

/** Settles a level's heights (over-relaxed, red corners then black). */
function settle(level: Level, thick: number) {
  const { columns, rows, cell, inside, steps, rise } = level;
  const w = columns + 1;
  const through = Math.max(4, thick / cell);
  const over = 2 / (1 + Math.sin(Math.PI / through));
  const cells: number[] = [];
  for (let parity = 0; parity < 2; parity++) {
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < columns; c++) {
        const at = r * w + c;
        if (inside[at] && ((r + c) & 1) === parity) cells.push(at);
      }
    }
  }
  const order = Int32Array.from(cells);
  // Each corner's four weights and its share, once.
  const weights = new Float64Array(order.length * 5);
  for (let k = 0; k < order.length; k++) {
    const s = order[k] * 4;
    const l = Math.max(NEAR, steps[s]);
    const ri = Math.max(NEAR, steps[s + 1]);
    const u = Math.max(NEAR, steps[s + 2]);
    const d = Math.max(NEAR, steps[s + 3]);
    const all = 2 / (l * ri) + 2 / (u * d);
    // A side the edge cuts is 0 there: it adds nothing.
    weights[k * 5] = steps[s] < 1 ? 0 : 2 / (l * (l + ri)) / all;
    weights[k * 5 + 1] = steps[s + 1] < 1 ? 0 : 2 / (ri * (l + ri)) / all;
    weights[k * 5 + 2] = steps[s + 2] < 1 ? 0 : 2 / (u * (u + d)) / all;
    weights[k * 5 + 3] = steps[s + 3] < 1 ? 0 : 2 / (d * (u + d)) / all;
    weights[k * 5 + 4] = (cell * cell) / all;
  }
  const most = Math.ceil(through * 4) + 20;
  for (let pass = 0; pass < most; pass++) {
    let moved = 0;
    let top = 0;
    for (let k = 0, q = 0; k < order.length; k++, q += 5) {
      const at = order[k];
      const next =
        weights[q] * rise[at - 1] +
        weights[q + 1] * rise[at + 1] +
        weights[q + 2] * rise[at - w] +
        weights[q + 3] * rise[at + w] +
        weights[q + 4];
      const by = (next - rise[at]) * over;
      rise[at] += by;
      if (by > moved) moved = by;
      else if (-by > moved) moved = -by;
      if (rise[at] > top) top = rise[at];
    }
    if (moved < top * 2e-5) break;
  }
}

/** A finer level begun from the coarser one's heights. */
function begin(fine: Level, coarse: Level) {
  const w = fine.columns + 1;
  const cw = coarse.columns + 1;
  for (let r = 0; r <= fine.rows; r++) {
    const y = Math.min(coarse.rows, r / 2);
    const y0 = Math.min(coarse.rows - 1, Math.floor(y));
    const fy = y - y0;
    for (let c = 0; c <= fine.columns; c++) {
      if (!fine.inside[r * w + c]) continue;
      const x = Math.min(coarse.columns, c / 2);
      const x0 = Math.min(coarse.columns - 1, Math.floor(x));
      const fx = x - x0;
      const at = y0 * cw + x0;
      fine.rise[r * w + c] =
        (coarse.rise[at] * (1 - fx) + coarse.rise[at + 1] * fx) * (1 - fy) +
        (coarse.rise[at + cw] * (1 - fx) + coarse.rise[at + cw + 1] * fx) * fy;
    }
  }
}

/** How `outlines` (closed) puff, null for nothing to puff. */
export function pillowOf(outlines: readonly Outline[]): Pillow | null {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  let area = 0;
  let around = 0;
  for (const { points } of outlines) {
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      left = Math.min(left, a.x);
      right = Math.max(right, a.x);
      top = Math.min(top, a.y);
      bottom = Math.max(bottom, a.y);
      area += (a.x * b.y - b.x * a.y) / 2;
      around += Math.hypot(b.x - a.x, b.y - a.y);
    }
  }
  const width = right - left;
  const height = bottom - top;
  if (!(width > 1e-6) || !(height > 1e-6) || !(Math.abs(area) > 0)) return null;
  // How wide its parts are, about: a long band's area over half its edge.
  const thick = Math.min(width, height, (2 * Math.abs(area)) / around);
  const cell = Math.max(
    Math.sqrt((width * height) / CELLS),
    Math.min(Math.max(width, height) / ACROSS, thick / THROUGH),
    Math.min(SMALLEST, Math.min(width, height) / 8),
  );
  // Even counts all the way down, so each coarser grid is every other line.
  const levels = Math.max(
    1,
    Math.min(5, Math.floor(Math.log2(Math.max(2, thick / cell / 3)))),
  );
  const by = 2 ** (levels - 1);
  const columns = (Math.ceil(width / cell / by) + 2) * by;
  const rows = (Math.ceil(height / cell / by) + 2) * by;
  const x0 = left - (columns * cell - width) / 2;
  const y0 = top - (rows * cell - height) / 2;
  let level: Level | null = null;
  for (let k = by; k >= 1; k /= 2) {
    const next: Level = levelOf(
      outlines,
      x0,
      y0,
      cell * k,
      columns / k,
      rows / k,
    );
    if (level) begin(next, level);
    settle(next, thick * 2);
    level = next;
  }
  if (!level) return null;
  const { rise, inside, steps } = level;
  let most = 0;
  for (const value of rise) if (value > most) most = value;
  if (!(most > 0)) return null;
  const w = columns + 1;
  const slopeX = new Float64Array(rise.length);
  const slopeY = new Float64Array(rise.length);
  for (let at = 0; at < rise.length; at++) rise[at] /= most;
  // The slope along a line of the grid (`by` to the next corner), of the
  // curve through the corner and what is each side of it: the next corner,
  // or the edge (0) where it comes first.
  const slope = (at: number, side: number, by: number) => {
    const a = Math.max(NEAR, steps[at * 4 + side]);
    const b = Math.max(NEAR, steps[at * 4 + side + 1]);
    // Right by the edge its own height says little: the two past it do.
    if (a < BESIDE && b === 1 && steps[(at + by) * 4 + side + 1] === 1) {
      return pastEdge(a, rise[at + by], rise[at + 2 * by]) / cell;
    }
    if (b < BESIDE && a === 1 && steps[(at - by) * 4 + side] === 1) {
      return -pastEdge(b, rise[at - by], rise[at - 2 * by]) / cell;
    }
    const before = a < 1 ? 0 : rise[at - by];
    const after = b < 1 ? 0 : rise[at + by];
    return (
      (((after - rise[at]) * a) / b + ((rise[at] - before) * b) / a) /
      ((a + b) * cell)
    );
  };
  for (let r = 1; r < rows; r++) {
    for (let c = 1; c < columns; c++) {
      const at = r * w + c;
      if (!inside[at]) continue;
      slopeX[at] = slope(at, 0, 1);
      slopeY[at] = slope(at, 2, w);
    }
  }
  return {
    left: x0,
    top: y0,
    cell,
    columns,
    rows,
    inside,
    rise,
    slopeX,
    slopeY,
  };
}

/** u at a point (0 outside), between the grid's corners. */
export function riseAt(pillow: Pillow, { x, y }: PathXY): number {
  const { left, top, cell, columns, rows, rise } = pillow;
  const u = (x - left) / cell;
  const v = (y - top) / cell;
  const c = Math.floor(u);
  const r = Math.floor(v);
  if (c < 0 || r < 0 || c >= columns || r >= rows) return 0;
  const [fx, fy] = [u - c, v - r];
  const at = r * (columns + 1) + c;
  const under = at + columns + 1;
  return (
    (rise[at] * (1 - fx) + rise[at + 1] * fx) * (1 - fy) +
    (rise[under] * (1 - fx) + rise[under + 1] * fx) * fy
  );
}

/**
 * How high u stands, 0–1: `volume` 1 round (over a circle, a ball), 0 a
 * cone (straight up from the edge).
 */
export const puff = (u: number, volume: number) =>
  volume * Math.sqrt(u) + (1 - volume) * (1 - Math.sqrt(Math.max(0, 1 - u)));
