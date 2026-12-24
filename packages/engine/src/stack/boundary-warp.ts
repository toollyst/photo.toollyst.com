import { largestBox, likeData, type StitchPixels } from './panorama';

/*
 * Lightroom's Boundary Warp: a stitched panorama's ragged edge bent out to
 * its rectangle, so cropping it loses little or nothing. Each column is
 * stretched from where the picture starts and ends in it to the full
 * height, then each row likewise across; how far is `amount`. The edges are
 * smoothed so straight lines bend gently, and kept inside the picture so
 * the stretch never pulls in the clear. Pure.
 */

/** Alpha from which a pixel counts as picture. */
export const COVERED = 128;
/** How far the edges are smoothed: a share of the side. */
const SMOOTH = 0.04;
/** A line the picture covers less of than this share is a sliver: it follows its neighbours. */
const CORE = 0.3;

export type Line = {
  /** Lines across, and pixels along each. */
  count: number;
  length: number;
  /** The byte of pixel `k` along line `line`. */
  at: (line: number, k: number) => number;
};

const columns = ({ width, height }: StitchPixels): Line => ({
  count: width,
  length: height,
  at: (line, k) => (k * width + line) * 4,
});

const rows = ({ width, height }: StitchPixels): Line => ({
  count: height,
  length: width,
  at: (line, k) => (line * width + k) * 4,
});

/** The running max (or min) of `values` over `radius` each way. */
function extreme(values: Float64Array, radius: number, most: boolean) {
  const out = new Float64Array(values.length);
  for (let i = 0; i < values.length; i++) {
    let best = values[i];
    const from = Math.max(0, i - radius);
    const to = Math.min(values.length - 1, i + radius);
    for (let j = from; j <= to; j++) {
      best = most ? Math.max(best, values[j]) : Math.min(best, values[j]);
    }
    out[i] = best;
  }
  return out;
}

function mean(values: Float64Array, radius: number) {
  const out = new Float64Array(values.length);
  for (let i = 0; i < values.length; i++) {
    const from = Math.max(0, i - radius);
    const to = Math.min(values.length - 1, i + radius);
    let sum = 0;
    for (let j = from; j <= to; j++) sum += values[j];
    out[i] = sum / (to - from + 1);
  }
  return out;
}

/** Where the picture starts and ends along each of `line`'s lines (-1 where it is clear). */
function coverage(data: ArrayLike<number>, line: Line) {
  const first = new Int32Array(line.count).fill(-1);
  const last = new Int32Array(line.count).fill(-1);
  for (let i = 0; i < line.count; i++) {
    for (let k = 0; k < line.length; k++) {
      if (data[line.at(i, k) + 3] < COVERED) continue;
      if (first[i] < 0) first[i] = k;
      last[i] = k;
    }
  }
  return { first, last };
}

/** The edges `stretch` stretches each line between: where the picture starts and ends along it. */
export type Edges = { start: Float64Array; end: Float64Array };

/**
 * Where the picture starts and ends along each line (`first`, `last`, -1
 * where it is clear; lines `length` long), smoothed and never outside it;
 * slivers take their neighbours'. Null when no line is more than a sliver.
 */
export function edgesOf(
  first: Int32Array,
  last: Int32Array,
  length: number,
): Edges | null {
  const count = first.length;
  const start = new Float64Array(count);
  const end = new Float64Array(count);
  const valid = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (first[i] < 0 || last[i] - first[i] + 1 < CORE * length) continue;
    start[i] = first[i];
    end[i] = last[i];
    valid[i] = 1;
  }
  const firstValid = valid.indexOf(1);
  if (firstValid < 0) return null;
  // Slivers carry the nearest line's edges, from the left and then back.
  let from = firstValid;
  for (let i = 0; i < count; i++) {
    if (valid[i]) from = i;
    else {
      start[i] = start[from];
      end[i] = end[from];
    }
  }
  for (let i = firstValid - 1; i >= 0; i--) {
    start[i] = start[firstValid];
    end[i] = end[firstValid];
  }
  // The max (min) first, so the smoothed edge stays inside the picture.
  const radius = Math.max(1, Math.round(count * SMOOTH));
  return {
    start: mean(extreme(start, radius, true), radius),
    end: mean(extreme(end, radius, false), radius),
  };
}

/**
 * Where along a line pixel `k` of the stretched line reads from: the
 * line's picture (`a` to `b` of `0` to `last`) run `amount` of the way
 * to both ends. It only grows with `k`.
 */
export function stretchedFrom(
  a: number,
  b: number,
  last: number,
  k: number,
  amount: number,
): number {
  const filled = a + (last > 0 ? (k / last) * (b - a) : 0);
  return Math.max(0, Math.min(last, k + (filled - k) * amount));
}

/** The pixels along a line whose places are worked out from one place in doubles (`stretchTable`). */
export const CELL = 32;
/** A pixel in the table's whole numbers: 24 bits, which a float holds exactly. */
export const FINE = 2 ** 24;

/**
 * Where each line reads from (`stretchedFrom` between its `edges`, lines
 * `last` + 1 long) as the GPU is told it (`layers/panorama/edges-gpu.ts`),
 * line after line: how far a pixel along moves (in `FINE`ths), then for
 * each `CELL` pixels of the line where the first of them reads, whole
 * pixels and the rest (in `FINE`ths). Whole numbers all, in doubles until
 * they are rounded, so the shader adds up a place exactly, however long
 * the line: in floats it would be 1e-3 px off at 9,600 px, which shows
 * between black and white. The cells are the picture's own, not a part's,
 * so a picture made in parts reads the same places.
 */
export function stretchTable(
  { start, end }: Edges,
  last: number,
  amount: number,
): Float32Array {
  const cells = Math.floor(last / CELL) + 1;
  const table = new Float32Array(start.length * (1 + cells * 2));
  let o = 0;
  for (let line = 0; line < start.length; line++) {
    const a = start[line];
    const b = end[line];
    table[o++] = Math.round(
      (1 - amount + (last > 0 ? (amount * (b - a)) / last : 0)) * FINE,
    );
    for (let cell = 0; cell < cells; cell++) {
      const place = stretchedFrom(a, b, last, cell * CELL, amount);
      const whole = Math.floor(place);
      table[o++] = whole;
      table[o++] = Math.round((place - whole) * FINE);
    }
  }
  return table;
}

/** The bytes of `stretchTable` for `lines` lines `length` long. */
export const stretchTableBytes = (lines: number, length: number) =>
  lines * (1 + (Math.floor((length - 1) / CELL) + 1) * 2) * 4;

/**
 * Lines `lines` (from, to) of a picture stretched `amount` between their
 * `found` edges, pixels `ks` (from, to) along each, read through `from`
 * (`data` where `at` says) into `out` (where `to` says); lines `last` + 1
 * long. What is clear stays as `out` holds it (0).
 */
export function stretchLines(
  data: ArrayLike<number>,
  from: Line['at'],
  out: { [index: number]: number },
  to: Line['at'],
  found: Edges,
  last: number,
  amount: number,
  lines: [number, number],
  ks: [number, number],
) {
  for (let i = lines[0]; i < lines[1]; i++) {
    const a = found.start[i];
    const b = found.end[i];
    for (let k = ks[0]; k < ks[1]; k++) {
      const s = stretchedFrom(a, b, last, k, amount);
      const k0 = Math.floor(s);
      const k1 = Math.min(last, k0 + 1);
      const t = s - k0;
      const p0 = from(i, k0);
      const p1 = from(i, k1);
      // Weighted by alpha, so the clear brings no black in.
      const w0 = data[p0 + 3] * (1 - t);
      const w1 = data[p1 + 3] * t;
      const alpha = w0 + w1;
      const at = to(i, k);
      if (alpha <= 0) continue;
      for (let c = 0; c < 3; c++) {
        out[at + c] = (data[p0 + c] * w0 + data[p1 + c] * w1) / alpha;
      }
      out[at + 3] = alpha;
    }
  }
}

/** Each line of `pixels` stretched so its picture runs `amount` of the way to both ends. */
function stretch<T extends StitchPixels>(
  pixels: T,
  line: Line,
  amount: number,
): T {
  const { data } = pixels;
  const { first, last } = coverage(data, line);
  const found = edgesOf(first, last, line.length);
  if (!found) return pixels;
  const out = likeData(pixels, data.length);
  stretchLines(
    data,
    line.at,
    out,
    line.at,
    found,
    line.length - 1,
    amount,
    [0, line.count],
    [0, line.length],
  );
  return { data: out, width: pixels.width, height: pixels.height } as T;
}

/**
 * The panorama with its edge warped `amount` (0–1) of the way out to its
 * rectangle: columns, then rows. 1 leaves little or no clear.
 */
export function boundaryWarp<T extends StitchPixels>(
  pixels: T,
  amount: number,
): T {
  const k = Math.max(0, Math.min(1, amount));
  if (k <= 0) return pixels;
  const tall = stretch(pixels, columns(pixels), k);
  return stretch(tall, rows(tall), k);
}

/** The side of the grid the filled box is looked for on. */
const GRID = 512;

/** The grid the filled box is looked for on: `gw` × `gh` cells, `g` a pixel. */
export function filledGrid(width: number, height: number) {
  const g = Math.min(1, GRID / Math.max(width, height));
  return {
    g,
    gw: Math.max(1, Math.floor(width * g)),
    gh: Math.max(1, Math.floor(height * g)),
  };
}

/** Marks off (0) the grid cells of `on` that row `y`'s clear pixels (`data`, RGBA, picture from alpha `covered`) lie in. */
export function markClear(
  on: Uint8Array,
  grid: ReturnType<typeof filledGrid>,
  data: ArrayLike<number>,
  width: number,
  y: number,
  height: number,
  covered = COVERED,
) {
  const { g, gw, gh } = grid;
  for (let row = 0; row < height; row++) {
    const gy = Math.min(gh - 1, Math.floor((y + row) * g));
    for (let x = 0; x < width; x++) {
      if (data[(row * width + x) * 4 + 3] >= covered) continue;
      on[gy * gw + Math.min(gw - 1, Math.floor(x * g))] = 0;
    }
  }
}

/** The largest box the picture fills, from its grid (`markClear`); null when that is all of it or none. */
export function filledBox(
  on: Uint8Array,
  { g, gw, gh }: ReturnType<typeof filledGrid>,
  width: number,
  height: number,
) {
  const cells = largestBox(on, gw, gh);
  if (!cells.width || !cells.height) return null;
  const x0 = Math.ceil(cells.x / g);
  const y0 = Math.ceil(cells.y / g);
  const w = Math.max(
    1,
    Math.min(width - x0, Math.floor((cells.x + cells.width) / g) - x0),
  );
  const h = Math.max(
    1,
    Math.min(height - y0, Math.floor((cells.y + cells.height) / g) - y0),
  );
  if (x0 === 0 && y0 === 0 && w === width && h === height) return null;
  return { x: x0, y: y0, width: w, height: h };
}

/** `pixels` cropped to the largest box its picture fills: none of the clear left. */
export function cropToFilled<T extends StitchPixels>(pixels: T): T {
  const { data, width, height } = pixels;
  const grid = filledGrid(width, height);
  // A cell is on when every pixel it covers is picture.
  const on = new Uint8Array(grid.gw * grid.gh).fill(1);
  markClear(on, grid, data, width, 0, height);
  const box = filledBox(on, grid, width, height);
  if (!box) return pixels;
  const out = likeData(pixels, box.width * box.height * 4);
  for (let y = 0; y < box.height; y++) {
    const from = ((box.y + y) * width + box.x) * 4;
    out.set(data.subarray(from, from + box.width * 4), y * box.width * 4);
  }
  return { data: out, width: box.width, height: box.height } as T;
}
