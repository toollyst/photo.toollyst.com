import type { Box, Plane, SpillPool, Values } from '../core/pixels/spill-plane';
import { cellsOf, markFilled } from '../retouch/fill-match';
import {
  COVERED,
  edgesOf,
  filledBox,
  filledGrid,
  type Line,
  markClear,
  stretchedFrom,
  stretchLines,
} from './boundary-warp';
import { CLEAR_ALPHA } from './fill-edges';

/*
 * What follows a panorama larger than the memory it may hold and wider
 * than one texture: its edge warped and cropped on the CPU
 * (high-bit-pipeline.md §3, RT-154). The stitch itself, Merge photos and
 * the edge of a panorama one texture holds do the same on the GPU
 * (`layers/panorama/stitch-gpu.ts`, `edges-gpu.ts`, `render/gpu/bands.ts`),
 * and ask here only what is found by reading a plane through. The panorama
 * and every picture in between are in tiles (`core/pixels/spill-plane.ts`), the
 * tiles not used for the longest on the disk's scratch past the pool's
 * limit, read back when needed; the work goes through them a band of rows
 * (or a strip of columns) at a time. Each is made a part at a time by the
 * same kernels the in-memory solvers run on the whole picture
 * (`stretchLines` …), each part read with the rows round it that the
 * kernel reads, so the pixels are the in-memory ones bit for bit; the
 * memory limit only says how many parts. What is worked out for the whole
 * picture at once (the edges a boundary warp stretches between, the filled
 * box) is worked out on its small grids as it is in memory.
 */

/** The share of the pool's limit the parts of one step may take at once; the rest is for tiles. */
const PART_SHARE = 0.5;

const roomOf = (pool: SpillPool) =>
  Math.max(1, Math.floor(pool.limit * PART_SHARE));

/** Rows of `rowBytes` such that `factor` of them fit the room for parts. */
const rowsFor = (pool: SpillPool, rowBytes: number, factor = 4) =>
  Math.max(1, Math.floor(roomOf(pool) / Math.max(1, rowBytes * factor)));

/** Row bands of `height` rows, `rows` each. */
function* bandsOf(height: number, rows: number) {
  for (let y = 0; y < height; y += rows) {
    yield { from: y, to: Math.min(height, y + rows) };
  }
}

/** A part to write, its bytes counted against the pool's limit until written. */
async function partOf(
  pool: SpillPool,
  length: number,
  kind: 'float' | 'byte' = 'float',
): Promise<Values> {
  const out =
    kind === 'float' ? new Float32Array(length) : new Uint8Array(length);
  await pool.take(out.byteLength);
  return out;
}

/** Writes `part` to `plane` at `box` and gives its bytes back. */
async function put(pool: SpillPool, plane: Plane, part: Values, box?: Box) {
  try {
    await plane.write(part, box);
  } finally {
    pool.done(part);
  }
}

const rowsBox = (plane: Plane, from: number, to: number): Box => ({
  x: 0,
  y: from,
  width: plane.width,
  height: to - from,
});

/** The smallest box holding `a` and `b` (null: none). */
function union(a: Box | null, b: Box | null): Box | null {
  if (!a) return b;
  if (!b) return a;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

/**
 * `box` cut until each part's reads (`reads`, bytes) fit the room for
 * parts, rows first, then columns; `run` on each.
 */
async function inParts(
  pool: SpillPool,
  box: Box,
  reads: (box: Box) => number,
  run: (box: Box) => Promise<void>,
  columns = true,
) {
  const room = roomOf(pool);
  const todo = [box];
  while (todo.length) {
    const part = todo.shift() as Box;
    const fits = reads(part) <= room;
    if (fits || (part.height === 1 && (!columns || part.width === 1))) {
      await run(part);
      continue;
    }
    if (part.height > 1) {
      const half = Math.ceil(part.height / 2);
      todo.unshift(
        { ...part, height: half },
        { ...part, y: part.y + half, height: part.height - half },
      );
    } else {
      const half = Math.ceil(part.width / 2);
      todo.unshift(
        { ...part, width: half },
        { ...part, x: part.x + half, width: part.width - half },
      );
    }
  }
}

/* ---------- Panorama ---------- */

/** `pixels`' lines across (rows) or down (columns), read in a part from (`left`, `top`), `cols` wide. */
const lineIn = (
  across: boolean,
  left: number,
  top: number,
  cols: number,
): Line['at'] =>
  across
    ? (line, k) => ((line - top) * cols + (k - left)) * 4
    : (line, k) => ((k - top) * cols + (line - left)) * 4;

/** Where the picture (alpha from `covered`) starts and ends along each line of `plane` (`coverage`, a band at a time). */
export async function coverageOf(
  plane: Plane,
  across: boolean,
  pool: SpillPool,
  covered = COVERED,
) {
  const { width, height } = plane;
  const count = across ? height : width;
  const first = new Int32Array(count).fill(-1);
  const last = new Int32Array(count).fill(-1);
  for (const band of bandsOf(height, rowsFor(pool, width * 16, 1))) {
    const data = await plane.read(rowsBox(plane, band.from, band.to));
    try {
      for (let y = band.from; y < band.to; y++) {
        const row = (y - band.from) * width;
        for (let x = 0; x < width; x++) {
          if (data[(row + x) * 4 + 3] < covered) continue;
          if (across) {
            if (first[y] < 0) first[y] = x;
            last[y] = x;
          } else {
            if (first[x] < 0) first[x] = y;
            last[x] = y;
          }
        }
      }
    } finally {
      pool.done(data);
    }
  }
  return { first, last };
}

/**
 * `stretch` a part at a time: each line of `plane` stretched `amount`
 * between its edges. A part of a column reads the rows its edges say it
 * stretches from (`guess`; else only its own, as a test of reading
 * again), and again with the rows it asked for past them.
 */
export async function stretchSpilled(
  plane: Plane,
  across: boolean,
  amount: number,
  pool: SpillPool,
  { guess = true } = {},
): Promise<Plane> {
  const { width, height } = plane;
  const length = across ? width : height;
  const { first, last } = await coverageOf(plane, across, pool);
  const found = edgesOf(first, last, length);
  if (!found) return plane;
  const end = length - 1;
  const out = pool.plane(width, height, 4);
  /** The rows a part reads: rows across read their own, columns down read where they stretch from. */
  const from = (part: Box): Box => {
    if (across) return { ...part, x: 0, width };
    if (!guess) return part;
    let r0 = Number.POSITIVE_INFINITY;
    let r1 = Number.NEGATIVE_INFINITY;
    for (let i = part.x; i < part.x + part.width; i++) {
      for (const k of [part.y, part.y + part.height - 1]) {
        const s = stretchedFrom(found.start[i], found.end[i], end, k, amount);
        r0 = Math.min(r0, Math.floor(s) - 1);
        r1 = Math.max(r1, Math.floor(s) + 2);
      }
    }
    r0 = Math.max(0, r0);
    r1 = Math.min(end, r1);
    return { x: part.x, y: r0, width: part.width, height: r1 - r0 + 1 };
  };
  // Rows across read their own row; columns down read along themselves,
  // so they go a strip of tiles at a time, top to bottom.
  const strip = across ? width : plane.tileWidth;
  const rows = rowsFor(pool, strip * 16 * 2, 1);
  for (let x = 0; x < width; x += strip) {
    for (const band of bandsOf(height, rows)) {
      await inParts(
        pool,
        {
          x,
          y: band.from,
          width: Math.min(strip, width - x),
          height: band.to - band.from,
        },
        (part) =>
          (from(part).height * from(part).width + part.height * part.width) *
          16,
        async (part) => {
          let read = from(part);
          for (;;) {
            const data = await plane.read(read);
            const target = await partOf(pool, part.width * part.height * 4);
            let low = Number.POSITIVE_INFINITY;
            let high = Number.NEGATIVE_INFINITY;
            const at = lineIn(across, read.x, read.y, read.width);
            const top = read.y;
            const bottom = read.y + read.height - 1;
            try {
              stretchLines(
                data,
                // A row across reads only itself; a column down notes a
                // row it reads outside the part, to read it again.
                across
                  ? at
                  : (line, k) => {
                      if (k < top || k > bottom) {
                        if (k < low) low = k;
                        if (k > high) high = k;
                      }
                      return at(line, k);
                    },
                target,
                lineIn(across, part.x, part.y, part.width),
                found,
                end,
                amount,
                across
                  ? [part.y, part.y + part.height]
                  : [part.x, part.x + part.width],
                across
                  ? [part.x, part.x + part.width]
                  : [part.y, part.y + part.height],
              );
            } finally {
              pool.done(data);
            }
            if (low > high) {
              await put(pool, out, target, part);
              break;
            }
            pool.done(target);
            read = union(read, {
              x: read.x,
              y: low,
              width: read.width,
              height: high - low + 1,
            }) as Box;
          }
        },
        !across,
      );
    }
  }
  return out;
}

/** `boundaryWarp` a part at a time: columns, then rows. The plane itself when it changes nothing. */
export async function boundaryWarpSpilled(
  plane: Plane,
  amount: number,
  pool: SpillPool,
): Promise<Plane> {
  const k = Math.max(0, Math.min(1, amount));
  if (k <= 0) return plane;
  const tall = await stretchSpilled(plane, false, k, pool);
  const out = await stretchSpilled(tall, true, k, pool);
  if (tall !== plane && tall !== out) tall.close();
  return out;
}

/** `cropToFilled` a band at a time (picture from alpha `covered`): the plane itself when nothing is cropped. */
export async function cropToFilledSpilled(
  plane: Plane,
  pool: SpillPool,
  covered = COVERED,
): Promise<Plane> {
  const { width, height } = plane;
  const grid = filledGrid(width, height);
  const on = new Uint8Array(grid.gw * grid.gh).fill(1);
  const rows = rowsFor(pool, width * 16, 1);
  for (const band of bandsOf(height, rows)) {
    const data = await plane.read(rowsBox(plane, band.from, band.to));
    markClear(on, grid, data, width, band.from, band.to - band.from, covered);
    pool.done(data);
  }
  const box = filledBox(on, grid, width, height);
  if (!box) return plane;
  const out = pool.plane(box.width, box.height, 4);
  for (const band of bandsOf(box.height, rowsFor(pool, box.width * 16, 1))) {
    const data = await plane.read({
      x: box.x,
      y: box.y + band.from,
      width: box.width,
      height: band.to - band.from,
    });
    await put(pool, out, data, rowsBox(out, band.from, band.to));
  }
  return out;
}

/**
 * How many pixels of each of `cores` (`fillCores`) are clear in `plane`
 * (RGBA, 0–1), a band at a time; and which, a bit each (`markFilled`),
 * given back to the pool when done with.
 */
export async function clearOf(
  plane: Plane,
  cores: readonly Box[],
  pool: SpillPool,
): Promise<{ clear: number[]; holes: Uint32Array }> {
  const { width, height } = plane;
  const clear = cores.map(() => 0);
  const { cellsW, cellsH } = cellsOf(width, height);
  const holes = new Uint32Array(cellsW * cellsH * 2);
  await pool.take(holes.byteLength);
  for (const band of bandsOf(height, rowsFor(pool, width * 16, 1))) {
    const data = await plane.read(rowsBox(plane, band.from, band.to));
    for (const [i, core] of cores.entries()) {
      const to = Math.min(band.to, core.y + core.height);
      for (let y = Math.max(band.from, core.y); y < to; y++) {
        const row = (y - band.from) * width;
        for (let x = core.x; x < core.x + core.width; x++) {
          if (data[(row + x) * 4 + 3] >= CLEAR_ALPHA) continue;
          markFilled(holes, cellsW, x, y);
          clear[i]++;
        }
      }
    }
    pool.done(data);
  }
  return { clear, holes };
}
