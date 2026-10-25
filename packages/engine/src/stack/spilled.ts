import { boxAcross, boxDown, boxDownFrom, boxRadii } from '../core/box-blur';
import type { Box, Plane, SpillPool, Values } from '../core/spill-plane';
import { inpaint } from '../retouch/patch-match';
import { type Warp, warpedFrom, warpRows } from './align';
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
import { CLEAR, FILL_BYTES_A_PIXEL } from './fill-edges';
import {
  contrastRows,
  exposureWeight,
  focusRadius,
  focusWeight,
  grayOf,
  type StackMode,
  stackPixels,
} from './merge';
import {
  gridPixel,
  gridRows,
  type PanoramaPlan,
  type Seen,
  type ShotPart,
  type StitchLayout,
  stitchLayout,
  stitchRows,
  stitchSeams,
  toPanorama,
} from './panorama';
import {
  expandedFrom,
  expandRows,
  halfOf,
  type Layer,
  levelsFor,
  reduceRows,
} from './pyramid';

/*
 * Panorama and Merge photos larger than the memory they may hold
 * (high-bit-pipeline.md §3, RT-154): the shots, the panorama and every
 * picture in between in tiles (`core/spill-plane.ts`), the tiles not
 * used for the longest on the disk's scratch past the pool's limit, read
 * back when needed; the work goes through them a band of rows (or a
 * strip of columns) at a time. Each is made a part at a time by the same kernels the
 * in-memory solvers run on the whole picture (`stitchRows`, `gridRows`,
 * `stretchLines`, `warpRows`, `reduceRows`, `expandRows`, `boxDown` …),
 * each part read with the rows round it that the kernel reads, so the
 * pixels are the in-memory ones bit for bit; the memory limit only says
 * how many parts. What is worked out for the whole picture at once (the
 * seams and exposures, the edges a boundary warp stretches between, the
 * filled box) is worked out on its small grids as it is in memory.
 *
 * The one exception is Fill Edges: its content-aware fill (PatchMatch)
 * looks for patches anywhere in the picture, so here it fills tile by
 * tile, each with room round it to take its texture from, the tile with
 * the most picture round it first (a filled tile is picture for the next).
 * Its fill is not the in-memory one's, the pixels kept are.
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

/** Rows `top` to `bottom` (inclusive) of `plane`, read (`Plane.read`). */
const rowsOf = (plane: Plane, top: number, bottom: number) =>
  plane.read(rowsBox(plane, top, bottom + 1));

/* ---------- reading parts of shots ---------- */

const unseen = (): Seen => ({
  x0: Number.POSITIVE_INFINITY,
  y0: Number.POSITIVE_INFINITY,
  x1: Number.NEGATIVE_INFINITY,
  y1: Number.NEGATIVE_INFINITY,
  out: false,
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
 * Runs `kernel` on the parts `boxes` of `planes` (RGBA; null: none),
 * each a `ShotPart` that notes what the kernel asks of it past it. When
 * it asked for a pixel outside a part, the parts are read again to hold
 * that too and it runs again: what it writes is the same either way.
 */
export async function onShots(
  pool: SpillPool,
  planes: Plane[],
  boxes: (Box | null)[],
  kernel: (parts: ShotPart[]) => void,
) {
  let asked = boxes;
  for (let round = 0; ; round++) {
    const parts: ShotPart[] = [];
    try {
      for (const [k, plane] of planes.entries()) {
        const box = asked[k];
        parts.push({
          data: box ? await plane.read(box) : new Float32Array(0),
          width: plane.width,
          height: plane.height,
          left: box?.x ?? 0,
          top: box?.y ?? 0,
          cols: box?.width ?? 0,
          rows: box?.height ?? 0,
          seen: unseen(),
        });
      }
      kernel(parts);
    } finally {
      pool.done(...parts.map((part) => part.data as Values));
    }
    if (!parts.some((part) => part.seen?.out)) return;
    if (round > 1) throw new Error('A part of a shot moved while it was read.');
    asked = parts.map((part, k) => {
      const seen = part.seen as Seen;
      return seen.out
        ? union(asked[k], {
            x: seen.x0,
            y: seen.y0,
            width: seen.x1 - seen.x0 + 1,
            height: seen.y1 - seen.y0 + 1,
          })
        : asked[k];
    });
  }
}

/**
 * The part of each placed shot the output pixels on `box`'s edge (as
 * `pixel` places them) read, and two pixels round: a part of a
 * perspective or cylindrical panorama reads no further than its edge does
 * (`onShots` reads more when it does).
 */
function shotBoxes(
  layout: StitchLayout,
  shots: Plane[],
  box: Box,
  pixel: (x: number, y: number) => [number, number],
): (Box | null)[] {
  const out: (Box | null)[] = shots.map(() => null);
  const near = shots.map(() => unseen());
  const visit = (x: number, y: number) => {
    const [px, py] = toPanorama(layout, ...pixel(x, y));
    for (let k = 0; k < shots.length; k++) {
      const at = layout.maps[k](px, py);
      if (!at) continue;
      const seen = near[k];
      seen.x0 = Math.min(seen.x0, at[0]);
      seen.y0 = Math.min(seen.y0, at[1]);
      seen.x1 = Math.max(seen.x1, at[0]);
      seen.y1 = Math.max(seen.y1, at[1]);
      seen.out = true;
    }
  };
  const right = box.x + box.width - 1;
  const bottom = box.y + box.height - 1;
  for (let x = box.x; x <= right; x++) {
    visit(x, box.y);
    visit(x, bottom);
  }
  for (let y = box.y; y <= bottom; y++) {
    visit(box.x, y);
    visit(right, y);
  }
  shots.forEach((shot, k) => {
    const seen = near[k];
    if (!seen.out) return;
    const x0 = Math.max(0, Math.floor(seen.x0) - 2);
    const y0 = Math.max(0, Math.floor(seen.y0) - 2);
    const x1 = Math.min(shot.width - 1, Math.floor(seen.x1) + 3);
    const y1 = Math.min(shot.height - 1, Math.floor(seen.y1) + 3);
    if (x1 < x0 || y1 < y0) return;
    out[k] = { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  });
  return out;
}

const bytesOf = (boxes: (Box | null)[], channels = 4) =>
  boxes.reduce(
    (sum, box) => sum + (box ? box.width * box.height * channels * 4 : 0),
    0,
  );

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

/**
 * `stitch` of the shots in `shots` (RGBA levels, by photo, at the sizes
 * `plan` placed them at) a part at a time: the same pixels, in a plane of
 * `pool`'s.
 */
export async function stitchSpilled(
  shots: Plane[],
  plan: PanoramaPlan,
  { blend = true, crop = false } = {},
  pool: SpillPool,
): Promise<Plane> {
  const layout = stitchLayout(plan, 1);
  const placed = plan.placed.map(({ index }) => shots[index]);
  const { gw, gh } = layout;
  const reach = placed.map(() => new Float32Array(gw * gh));
  const light = placed.map(() => new Float32Array(gw * gh));
  // The grid, a few of its rows at a time (each its own pixels).
  const grid = (box: Box) =>
    shotBoxes(layout, placed, box, (x, y) => gridPixel(layout, x, y));
  await inParts(
    pool,
    { x: 0, y: 0, width: gw, height: gh },
    (box) => bytesOf(grid(box)),
    (box) =>
      onShots(pool, placed, grid(box), (parts) =>
        gridRows(
          layout,
          parts,
          reach,
          light,
          box.y,
          box.y + box.height,
          box.x,
          box.x + box.width,
        ),
      ),
  );
  const seams = stitchSeams(layout, plan, reach, light, { blend, crop });
  const { box } = seams;
  const out = pool.plane(box.width, box.height, 4);
  const reads = (part: Box) =>
    shotBoxes(layout, placed, part, (x, y) => [box.x + x, box.y + y]);
  const rows = rowsFor(pool, box.width * 16 * (placed.length + 1), 1);
  for (const band of bandsOf(box.height, rows)) {
    await inParts(
      pool,
      { x: 0, y: band.from, width: box.width, height: band.to - band.from },
      (part) => bytesOf(reads(part)) + part.width * part.height * 16,
      async (part) => {
        const data = await partOf(pool, part.width * part.height * 4);
        try {
          await onShots(pool, placed, reads(part), (parts) => {
            data.fill(0);
            stitchRows(layout, parts, seams, part, data);
          });
        } catch (error) {
          pool.done(data);
          throw error;
        }
        await put(pool, out, data, part);
      },
    );
  }
  return out;
}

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

/** Where the picture starts and ends along each line of `plane` (`coverage`, a band at a time). */
async function coverageOf(plane: Plane, across: boolean, pool: SpillPool) {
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
          if (data[(row + x) * 4 + 3] < COVERED) continue;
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

/** `cropToFilled` a band at a time: the plane itself when nothing is cropped. */
export async function cropToFilledSpilled(
  plane: Plane,
  pool: SpillPool,
): Promise<Plane> {
  const { width, height } = plane;
  const grid = filledGrid(width, height);
  const on = new Uint8Array(grid.gw * grid.gh).fill(1);
  const rows = rowsFor(pool, width * 16, 1);
  for (const band of bandsOf(height, rows)) {
    const data = await plane.read(rowsBox(plane, band.from, band.to));
    markClear(on, grid, data, width, band.from, band.to - band.from);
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
 * `fillEdges` for a plane larger than memory, in place: its clear filled
 * tile by tile from the picture round each tile, then every pixel
 * opaque. Not the in-memory fill (see above); the plane itself.
 */
export async function fillEdgesSpilled(
  plane: Plane,
  pool: SpillPool,
): Promise<Plane> {
  const { width, height } = plane;
  // Tiles whose context (the tile and half a tile round it) fits the room.
  const side = Math.max(
    32,
    Math.min(
      2048,
      Math.floor(Math.sqrt(roomOf(pool) / FILL_BYTES_A_PIXEL) / 2),
    ),
  );
  const across = Math.ceil(width / side);
  const down = Math.ceil(height / side);
  const holes = new Float64Array(across * down);
  let total = 0;
  for (const band of bandsOf(height, rowsFor(pool, width * 16, 1))) {
    const data = await plane.read(rowsBox(plane, band.from, band.to));
    for (let y = band.from; y < band.to; y++) {
      const row = (y - band.from) * width;
      for (let x = 0; x < width; x++) {
        if (data[(row + x) * 4 + 3] >= CLEAR) continue;
        holes[Math.floor(y / side) * across + Math.floor(x / side)]++;
        total++;
      }
    }
    pool.done(data);
  }
  if (!total) return plane;
  // How much of the tiles round a tile is still to fill: least first.
  const share = (tile: number) => {
    const tx = tile % across;
    const ty = (tile - tx) / across;
    let clear = 0;
    let all = 0;
    for (let y = Math.max(0, ty - 1); y <= Math.min(down - 1, ty + 1); y++) {
      for (
        let x = Math.max(0, tx - 1);
        x <= Math.min(across - 1, tx + 1);
        x++
      ) {
        clear += holes[y * across + x];
        all += side * side;
      }
    }
    return clear / all;
  };
  for (;;) {
    let next = -1;
    let best = Number.POSITIVE_INFINITY;
    for (let tile = 0; tile < holes.length; tile++) {
      if (!holes[tile]) continue;
      const s = share(tile);
      if (s < best) {
        best = s;
        next = tile;
      }
    }
    if (next < 0) break;
    holes[next] = 0;
    const tx = next % across;
    const ty = (next - tx) / across;
    const core = {
      x: tx * side,
      y: ty * side,
      width: Math.min(side, width - tx * side),
      height: Math.min(side, height - ty * side),
    };
    const margin = Math.ceil(side / 2);
    const x0 = Math.max(0, core.x - margin);
    const y0 = Math.max(0, core.y - margin);
    const context = {
      x: x0,
      y: y0,
      width: Math.min(width, core.x + core.width + margin) - x0,
      height: Math.min(height, core.y + core.height + margin) - y0,
    };
    const data = (await plane.read(context)) as Float32Array;
    const count = context.width * context.height;
    const hole = new Uint8Array(count);
    for (let p = 0; p < count; p++) if (data[p * 4 + 3] < CLEAR) hole[p] = 1;
    await pool.take(count * FILL_BYTES_A_PIXEL);
    let filled: Float32Array;
    try {
      filled = inpaint(
        { data, width: context.width, height: context.height },
        hole,
      ).data;
    } finally {
      pool.done(count * FILL_BYTES_A_PIXEL);
    }
    const kept = await partOf(pool, core.width * core.height * 4);
    for (let y = 0; y < core.height; y++) {
      for (let x = 0; x < core.width; x++) {
        const from = (core.y + y - y0) * context.width + core.x + x - x0;
        const to = (y * core.width + x) * 4;
        for (let c = 0; c < 4; c++) kept[to + c] = filled[from * 4 + c];
        if (hole[from]) kept[to + 3] = 255;
      }
    }
    pool.done(data);
    await put(pool, plane, kept, core);
  }
  // Every pixel opaque, as the fill leaves them.
  for (const band of bandsOf(height, rowsFor(pool, width * 16, 1))) {
    const box = rowsBox(plane, band.from, band.to);
    const data = await plane.read(box);
    for (let p = 3; p < data.length; p += 4) data[p] = 255;
    await put(pool, plane, data, box);
  }
  return plane;
}

/* ---------- Merge photos ---------- */

/** A photo to merge: its RGB floats and where it covers (bytes, 1 where it does; null: everywhere). */
export type SpilledShot = { image: Plane; covered: Plane | null };

/** `warpLayer` a band at a time: `image` (RGB) lined up by `warp`, and where it covers. */
export async function warpSpilled(
  image: Plane,
  warp: Warp,
  pool: SpillPool,
): Promise<SpilledShot> {
  const { width, height, channels } = image;
  const out = pool.plane(width, height, channels);
  const covered = pool.plane(width, height, 1, 'byte');
  const rows = rowsFor(pool, width * channels * 4, 4);
  for (const band of bandsOf(height, rows)) {
    const lines = band.to - band.from;
    let [top, bottom] = warpedFrom(warp, width, height, band.from, band.to);
    for (;;) {
      const data = (await rowsOf(image, top, bottom)) as Float32Array;
      const lined = (await partOf(
        pool,
        width * lines * channels,
      )) as Float32Array;
      const where = (await partOf(pool, width * lines, 'byte')) as Uint8Array;
      const needs = warpRows(
        data,
        top,
        bottom,
        width,
        height,
        channels,
        warp,
        band.from,
        band.to,
        lined,
        where,
      );
      pool.done(data);
      if (!needs) {
        await put(pool, out, lined, rowsBox(out, band.from, band.to));
        await put(pool, covered, where, rowsBox(covered, band.from, band.to));
        break;
      }
      pool.done(lined, where);
      // Past what its corners said: the rows it asked for.
      [top, bottom] = needs;
    }
  }
  return { image: out, covered };
}

/** 1 for every pixel of `count`: where a photo that covers everywhere covers. */
const everywhere = (count: number) => new Uint8Array(count).fill(1);

/** Rows `from` to `to` of where each shot covers. */
async function coveredRows(
  shots: SpilledShot[],
  from: number,
  to: number,
): Promise<Uint8Array[]> {
  const out: Uint8Array[] = [];
  for (const { covered, image } of shots) {
    out.push(
      covered
        ? ((await rowsOf(covered, from, to - 1)) as Uint8Array)
        : everywhere(image.width * (to - from)),
    );
  }
  return out;
}

/** Gives back what `coveredRows` read (the made ones were never counted). */
const doneCovered = (
  pool: SpillPool,
  shots: SpilledShot[],
  rows: Uint8Array[],
) => pool.done(...rows.filter((_, k) => shots[k].covered));

/** `stackPixels` a band at a time. */
async function stackSpilled(
  shots: SpilledShot[],
  mode: StackMode,
  pool: SpillPool,
): Promise<Plane> {
  const { width, height } = shots[0].image;
  const out = pool.plane(width, height, 3);
  const rows = rowsFor(pool, width * (12 + 1) * (shots.length + 1), 1);
  for (const band of bandsOf(height, rows)) {
    const lines = band.to - band.from;
    const images: Layer[] = [];
    for (const { image } of shots) {
      images.push({
        width,
        height: lines,
        channels: 3,
        data: (await rowsOf(image, band.from, band.to - 1)) as Float32Array,
      });
    }
    const covered = await coveredRows(shots, band.from, band.to);
    const merged = stackPixels(images, mode, covered);
    pool.done(...images.map((image) => image.data));
    doneCovered(pool, shots, covered);
    await pool.take(merged.data.byteLength);
    await put(pool, out, merged.data, rowsBox(out, band.from, band.to));
  }
  return out;
}

/**
 * Each pixel's |Laplacian| (`contrastRows`) of rows `from` to `to` of
 * `image`'s gray, from the rows round them; with the rows read.
 */
async function contrastOfRows(
  image: Plane,
  from: number,
  to: number,
  pool: SpillPool,
) {
  const { width, height } = image;
  const top = Math.max(0, from - 1);
  const bottom = Math.min(height - 1, to);
  const data = (await rowsOf(image, top, bottom)) as Float32Array;
  const gray = grayOf({
    width,
    height: bottom - top + 1,
    channels: 3,
    data,
  });
  const contrast = (await partOf(pool, width * (to - from))) as Float32Array;
  contrastRows(gray, top, width, height, from, to, contrast);
  return { data, top, contrast };
}

/** Each shot's weight in exposure fusion, a band at a time (`exposureFusion`'s). */
async function fusionWeights(
  shots: SpilledShot[],
  pool: SpillPool,
): Promise<Plane[]> {
  const { width, height } = shots[0].image;
  const rows = rowsFor(pool, width * 12, 4);
  const out: Plane[] = [];
  for (const shot of shots) {
    const weights = pool.plane(width, height, 1);
    out.push(weights);
    for (const band of bandsOf(height, rows)) {
      const lines = band.to - band.from;
      const { data, top, contrast } = await contrastOfRows(
        shot.image,
        band.from,
        band.to,
        pool,
      );
      const covered = await coveredRows([shot], band.from, band.to);
      const w = (await partOf(pool, width * lines)) as Float32Array;
      const shift = (band.from - top) * width;
      for (let p = 0; p < w.length; p++) {
        const q = (p + shift) * 3;
        w[p] = !covered[0][p]
          ? 0
          : exposureWeight(data[q], data[q + 1], data[q + 2], contrast[p]);
      }
      pool.done(data, contrast);
      doneCovered(pool, [shot], covered);
      await put(pool, weights, w, rowsBox(weights, band.from, band.to));
    }
  }
  return out;
}

/** `boxBlur` of a one-channel plane a band at a time, in place (`boxAcross`, then `boxDown`, for each box). */
async function boxBlurSpilled(target: Plane, sigma: number, pool: SpillPool) {
  const { width, height } = target;
  const buffer = pool.plane(width, height, 1);
  try {
    for (const radius of boxRadii(sigma)) {
      const rows = rowsFor(pool, width * 4, 4);
      for (const band of bandsOf(height, rows)) {
        const box = rowsBox(target, band.from, band.to);
        const data = (await target.read(box)) as Float32Array;
        const across = (await partOf(pool, data.length)) as Float32Array;
        boxAcross(data, across, width, band.to - band.from, radius, 1);
        pool.done(data);
        await put(pool, buffer, across, box);
      }
      const sums = new Float64Array(width);
      const reach = Math.ceil(radius);
      const down = Math.max(1, rows - 2 * reach);
      for (const band of bandsOf(height, down)) {
        const [top, bottom] = boxDownFrom(radius, height, band.from, band.to);
        const data = (await rowsOf(buffer, top, bottom)) as Float32Array;
        const out = (await partOf(
          pool,
          width * (band.to - band.from),
        )) as Float32Array;
        boxDown(
          data,
          top,
          out,
          width,
          height,
          radius,
          1,
          sums,
          band.from,
          band.to,
        );
        pool.done(data);
        await put(pool, target, out, rowsBox(target, band.from, band.to));
      }
    }
  } finally {
    buffer.close();
  }
}

/** Each shot's weight in focus stacking, a band at a time (`focusStack`'s). */
async function focusWeights(
  shots: SpilledShot[],
  pool: SpillPool,
): Promise<Plane[]> {
  const { width, height } = shots[0].image;
  const rows = rowsFor(pool, width * 12, 4);
  const out: Plane[] = [];
  for (const shot of shots) {
    const sharp = pool.plane(width, height, 1);
    out.push(sharp);
    for (const band of bandsOf(height, rows)) {
      const { data, contrast } = await contrastOfRows(
        shot.image,
        band.from,
        band.to,
        pool,
      );
      pool.done(data);
      await put(pool, sharp, contrast, rowsBox(sharp, band.from, band.to));
    }
    await boxBlurSpilled(sharp, focusRadius(width, height), pool);
    for (const band of bandsOf(height, rows)) {
      const box = rowsBox(sharp, band.from, band.to);
      const w = (await sharp.read(box)) as Float32Array;
      const covered = await coveredRows([shot], band.from, band.to);
      for (let p = 0; p < w.length; p++) {
        w[p] = !covered[0][p] ? 0 : focusWeight(w[p]);
      }
      doneCovered(pool, [shot], covered);
      await put(pool, sharp, w, box);
    }
  }
  return out;
}

/** `reduce` of a plane a band at a time: half its size. */
async function reduceSpilled(from: Plane, pool: SpillPool): Promise<Plane> {
  const { width, height, channels } = from;
  const out = pool.plane(halfOf(width), halfOf(height), channels);
  const rows = rowsFor(pool, out.width * channels * 4, 6);
  for (const band of bandsOf(out.height, rows)) {
    const top = Math.min(height - 1, Math.max(0, band.from * 2 - 2));
    const bottom = Math.min(height - 1, Math.max(0, (band.to - 1) * 2 + 2));
    const data = (await rowsOf(from, top, bottom)) as Float32Array;
    const half = (await partOf(
      pool,
      out.width * (band.to - band.from) * channels,
    )) as Float32Array;
    reduceRows(data, top, width, height, channels, band.from, band.to, half);
    pool.done(data);
    await put(pool, out, half, rowsBox(out, band.from, band.to));
  }
  return out;
}

/** Rows `from` to `to` of `small` enlarged to `wide` × `tall` (`expandRows`). */
async function expandedRows(
  small: Plane,
  wide: number,
  tall: number,
  from: number,
  to: number,
  pool: SpillPool,
): Promise<Float32Array> {
  const [top, bottom] = expandedFrom(small.height, tall, from, to);
  const data = (await rowsOf(small, top, bottom)) as Float32Array;
  const up = (await partOf(
    pool,
    wide * (to - from) * small.channels,
  )) as Float32Array;
  expandRows(
    data,
    top,
    small.width,
    small.height,
    small.channels,
    wide,
    tall,
    from,
    to,
    up,
  );
  pool.done(data);
  return up;
}

/** `pyramidBlend` a band at a time: the shots blended by `weights` in Laplacian pyramids. */
async function pyramidBlendSpilled(
  shots: SpilledShot[],
  weights: Plane[],
  pool: SpillPool,
): Promise<Plane> {
  const { width, height } = shots[0].image;
  const count = shots.length;
  const levels = levelsFor(width, height);
  const rowsAt = (wide: number) => rowsFor(pool, wide * 16, 6);
  // Normalize: each pixel's weights add up to one.
  const total = pool.plane(width, height, 1);
  for (const band of bandsOf(height, rowsAt(width))) {
    const sum = (await partOf(
      pool,
      width * (band.to - band.from),
    )) as Float32Array;
    for (const w of weights) {
      const part = await rowsOf(w, band.from, band.to - 1);
      for (let p = 0; p < sum.length; p++) sum[p] += part[p];
      pool.done(part);
    }
    await put(pool, total, sum, rowsBox(total, band.from, band.to));
  }
  const sizes = [{ width, height }];
  for (let i = 1; i < levels; i++) {
    sizes.push({
      width: halfOf(sizes[i - 1].width),
      height: halfOf(sizes[i - 1].height),
    });
  }
  const result = sizes.map((size) => pool.plane(size.width, size.height, 3));
  for (const [k, shot] of shots.entries()) {
    const normal = pool.plane(width, height, 1);
    for (const band of bandsOf(height, rowsAt(width))) {
      const w = await rowsOf(weights[k], band.from, band.to - 1);
      const t = await rowsOf(total, band.from, band.to - 1);
      for (let p = 0; p < w.length; p++) {
        w[p] = t[p] > 0 ? w[p] / t[p] : 1 / count;
      }
      pool.done(t);
      await put(pool, normal, w, rowsBox(normal, band.from, band.to));
    }
    weights[k].close();
    const gw = [normal];
    const gauss = [shot.image];
    for (let i = 1; i < levels; i++) {
      gw.push(await reduceSpilled(gw[i - 1], pool));
      gauss.push(await reduceSpilled(gauss[i - 1], pool));
    }
    for (let i = 0; i < levels; i++) {
      const { width: wide, height: tall } = sizes[i];
      for (const band of bandsOf(tall, rowsAt(wide))) {
        const level = (await rowsOf(
          gauss[i],
          band.from,
          band.to - 1,
        )) as Float32Array;
        if (i < levels - 1) {
          const up = await expandedRows(
            gauss[i + 1],
            wide,
            tall,
            band.from,
            band.to,
            pool,
          );
          for (let q = 0; q < level.length; q++) level[q] = level[q] - up[q];
          pool.done(up);
        }
        const wl = await rowsOf(gw[i], band.from, band.to - 1);
        const out = (await rowsOf(
          result[i],
          band.from,
          band.to - 1,
        )) as Float32Array;
        for (let p = 0; p < wl.length; p++) {
          for (let c = 0; c < 3; c++)
            out[p * 3 + c] += level[p * 3 + c] * wl[p];
        }
        pool.done(level, wl);
        await put(pool, result[i], out, rowsBox(result[i], band.from, band.to));
      }
    }
    for (const g of gw) g.close();
    for (const g of gauss.slice(1)) g.close();
  }
  total.close();
  // A pyramid rings a little past what went in: kept within 0–1, or as
  // far past it as the pictures go (light past white stays light).
  let least = 0;
  let most = 1;
  for (const { image } of shots) {
    for (const band of bandsOf(height, rowsAt(width))) {
      const data = await rowsOf(image, band.from, band.to - 1);
      for (const v of data) {
        if (v < least) least = v;
        if (v > most) most = v;
      }
      pool.done(data);
    }
  }
  // Collapsed from the top, each level the next enlarged plus its own.
  let image = result[levels - 1];
  for (let i = levels - 2; i >= 0; i--) {
    const { width: wide, height: tall } = sizes[i];
    const next = pool.plane(wide, tall, 3);
    for (const band of bandsOf(tall, rowsAt(wide))) {
      const level = (await rowsOf(
        result[i],
        band.from,
        band.to - 1,
      )) as Float32Array;
      const up = await expandedRows(
        image,
        wide,
        tall,
        band.from,
        band.to,
        pool,
      );
      for (let q = 0; q < level.length; q++) level[q] = level[q] + up[q];
      pool.done(up);
      await put(pool, next, level, rowsBox(next, band.from, band.to));
    }
    image.close();
    result[i].close();
    image = next;
  }
  for (const band of bandsOf(height, rowsAt(width))) {
    const box = rowsBox(image, band.from, band.to);
    const data = await image.read(box);
    for (let q = 0; q < data.length; q++) {
      data[q] = Math.max(least, Math.min(most, data[q]));
    }
    await put(pool, image, data, box);
  }
  return image;
}

/**
 * Merge photos a band at a time (`exposureFusion`, `focusStack`,
 * `stackPixels`): the same pixels, in a plane of `pool`'s (RGB).
 */
export async function mergeSpilled(
  shots: SpilledShot[],
  mode: string,
  pool: SpillPool,
): Promise<Plane> {
  if (mode === 'hdr') {
    return pyramidBlendSpilled(shots, await fusionWeights(shots, pool), pool);
  }
  if (mode === 'focus') {
    return pyramidBlendSpilled(shots, await focusWeights(shots, pool), pool);
  }
  return stackSpilled(shots, mode as StackMode, pool);
}
