import type { PixelBox } from '../../retouch/pixels';
import { cellsUnder, type Swath } from './capsules';
import { Cells, FULL, PER_CELL, type ReadMask, SIDE } from './cells';
import { cellsRound, guidedLines } from './guided';
import { type PixelBlocks, READ } from './pixels';
import { byte, type Steps } from './plane';
import { EPS } from './radius';

/*
 * What is under a brush found again from the picture (Levin, Lischinski and
 * Weiss's closed form): in every three by three cells, how much is in is a
 * straight line of the color, and the mask round the brush, which stays,
 * says which way. By cells a tenth of the brush; held a little to what the
 * guided filter says of the same place, so that where the mask was about
 * right it stays so. The way it was found is lines from color to how much
 * is in, one a cell: put on the picture's own pixels when they are asked
 * for. It is the one place that says what is under a brush: a model that
 * tells hair could stand here instead.
 */

/** What was found under a brush: how much of each pixel is in. */
export type Found = {
  /** A byte a pixel into `out` (the box's own rows) where `where` isn't 0. */
  onto(
    pixels: PixelBlocks,
    box: PixelBox,
    where: Uint8Array,
    out: Uint8Array,
  ): void;
  bytes: number;
};

/** How much what the guided filter says counts, against the lines. */
const HOLD = 0.1;
/** How much colors (0–1, squared) have to differ in three by three cells. */
const LEAST = 1e-6;
/** Steps toward the answer at most, and how near is near enough. */
const MOST_STEPS = 250;
const ENOUGH = 1e-3;
/** Cells a side of the squares they are looked up by. */
const SHIFT = 5;
const BLOCK = 1 << SHIFT;
const INSIDE = BLOCK - 1;

/** Pixels a side of the cells a brush is worked out by, and over how many it comes in at its edge. */
export const findCell = (reach: number) => Math.max(1, Math.round(reach / 10));
export const findFade = (reach: number) => 1.5 * findCell(reach);
/** Pixels past the brush's edge that are read too. */
export const findReach = (reach: number) => Math.ceil(reach * 2.6) + 12;

/** Some of a picture's cells, numbered in the order they came. */
class CellList {
  private readonly blocks = new Map<number, Int32Array>();
  private readonly wide: number;
  x = new Int32Array(1024);
  y = new Int32Array(1024);
  many = 0;
  /** The square looked in last: the next is mostly in it too. */
  private last = -1;
  private lastBlock: Int32Array | undefined;

  constructor(
    readonly across: number,
    readonly down: number,
  ) {
    this.wide = Math.ceil(across / BLOCK);
  }

  /** The number of a cell; −1: it isn't one of them. */
  at(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.across || y >= this.down) return -1;
    const key = (y >> SHIFT) * this.wide + (x >> SHIFT);
    if (key !== this.last) {
      this.last = key;
      this.lastBlock = this.blocks.get(key);
    }
    const block = this.lastBlock;
    return block ? block[((y & INSIDE) << SHIFT) | (x & INSIDE)] : -1;
  }

  add(x: number, y: number) {
    const key = (y >> SHIFT) * this.wide + (x >> SHIFT);
    let block = key === this.last ? this.lastBlock : this.blocks.get(key);
    if (!block) {
      block = new Int32Array(BLOCK * BLOCK).fill(-1);
      this.blocks.set(key, block);
    }
    this.last = key;
    this.lastBlock = block;
    const at = ((y & INSIDE) << SHIFT) | (x & INSIDE);
    if (block[at] >= 0) return;
    if (this.many === this.x.length) {
      const more = (from: Int32Array) => {
        const to = new Int32Array(from.length * 2);
        to.set(from);
        return to;
      };
      this.x = more(this.x);
      this.y = more(this.y);
    }
    block[at] = this.many;
    this.x[this.many] = x;
    this.y[this.many++] = y;
  }

  /** Lets go of what only adding takes. */
  trimmed(): this {
    this.x = this.x.slice(0, this.many);
    this.y = this.y.slice(0, this.many);
    return this;
  }

  get bytes(): number {
    return this.blocks.size * BLOCK * BLOCK * 4 + this.many * 8;
  }
}

/**
 * What is under a brush, from the mask as it was before it (`kept`: what is
 * outside the brush stays that) and the picture. `tired`: a pixel it is not
 * to be found at again. Null when there is nothing to find.
 */
export function* findUnder(
  swath: Swath,
  kept: ReadMask,
  tired: (x: number, y: number) => boolean,
  pixels: PixelBlocks,
): Steps<Found | null> {
  const { reach, size } = swath;
  const cell = findCell(reach);
  const cells = new Cells(pixels, kept, cell);
  const { across, down } = cells;
  const list = new CellList(across, down);
  // First those to be found, then what is round them: read, and staying.
  cellsUnder(swath, cell, reach, (row, from, to) => {
    const y = Math.min(size.height - 1, Math.floor((row + 0.5) * cell));
    for (let x = from; x <= to; x++) {
      const px = Math.min(size.width - 1, Math.floor((x + 0.5) * cell));
      if (!tired(px, y)) list.add(x, row);
    }
  });
  const open = list.many;
  if (!open) return null;
  cellsUnder(swath, cell, reach + 6.5 * cell, (row, from, to) => {
    for (let x = from; x <= to; x++) list.add(x, row);
  });
  list.trimmed();
  yield;
  const { many } = list;
  // Their colors, and how much of each is in.
  const colors = new Float64Array(many * 3);
  const held = new Float64Array(many);
  for (let i = 0; i < many; i++) {
    const [x, y] = [list.x[i], list.y[i]];
    const block = cells.block(Math.floor(x / SIDE), Math.floor(y / SIDE));
    const at = ((y % SIDE) * SIDE + (x % SIDE)) * PER_CELL;
    colors[i * 3] = block[at] / FULL;
    colors[i * 3 + 1] = block[at + 1] / FULL;
    colors[i * 3 + 2] = block[at + 2] / FULL;
    held[i] = block[at + 3] / FULL;
    if (i % 65536 === 65535) yield;
  }
  yield;
  const hold = yield* heldTo(list, open, colors, cell, reach, kept, pixels);
  yield* solve(list, open, colors, held, hold);
  const lines = linesOf(list, colors, held);
  yield;
  return new Under(list, lines, cell);
}

/** What the guided filter, its windows as wide as the brush, says of the cells to be found. */
function* heldTo(
  list: CellList,
  open: number,
  colors: Float64Array,
  cell: number,
  reach: number,
  kept: ReadMask,
  pixels: PixelBlocks,
): Steps<Float64Array> {
  const side = Math.max(1, Math.round(reach / 6));
  const window = Math.max(1, Math.round(reach / side));
  const cells = new Cells(pixels, kept, side);
  const out = new Float64Array(open);
  // By tiles, each cell with the others in its own.
  const tile = Math.max(1, Math.floor((SIDE * side) / cell)) * cell;
  const wide = Math.ceil(pixels.size.width / tile);
  const inTile = new Map<number, number[]>();
  for (let i = 0; i < open; i++) {
    const key =
      Math.floor((list.y[i] * cell) / tile) * wide +
      Math.floor((list.x[i] * cell) / tile);
    const those = inTile.get(key);
    if (those) those.push(i);
    else inTile.set(key, [i]);
  }
  for (const [key, those] of inTile) {
    const box = {
      x: (key % wide) * tile,
      y: Math.floor(key / wide) * tile,
      width: tile,
      height: tile,
    };
    const lines = guidedLines(cells, cellsRound(box, side, cells), window, EPS);
    const { data, x, y, width } = lines;
    for (const i of those) {
      const fx = Math.min(
        cells.across - 1,
        Math.max(0, ((list.x[i] + 0.5) * cell) / side - 0.5),
      );
      const fy = Math.min(
        cells.down - 1,
        Math.max(0, ((list.y[i] + 0.5) * cell) / side - 0.5),
      );
      const [cx, cy] = [Math.floor(fx), Math.floor(fy)];
      const [u, v] = [fx - cx, fy - cy];
      const right = Math.min(cells.across - 1, cx + 1) - x;
      const under = (Math.min(cells.down - 1, cy + 1) - y) * width;
      const over = (cy - y) * width;
      const line = (c: number) =>
        (data[(over + cx - x) * 4 + c] * (1 - u) +
          data[(over + right) * 4 + c] * u) *
          (1 - v) +
        (data[(under + cx - x) * 4 + c] * (1 - u) +
          data[(under + right) * 4 + c] * u) *
          v;
      const value =
        line(0) * colors[i * 3] +
        line(1) * colors[i * 3 + 1] +
        line(2) * colors[i * 3 + 2] +
        line(3);
      out[i] = Math.min(1, Math.max(0, value));
    }
    yield;
  }
  return out;
}

/** The windows of three by three cells with one to be found in them. */
type Windows = {
  many: number;
  /** The nine cells of each. */
  cells: Int32Array;
  /** The mean color of each, and the spread of its colors turned round. */
  mean: Float64Array;
  spread: Float64Array;
};

function windowsOf(
  list: CellList,
  open: number,
  colors: Float64Array,
): Windows {
  const { across, down } = list;
  const centers: number[] = [];
  const seen = new CellList(across, down);
  for (let i = 0; i < open; i++) {
    for (let j = -1; j <= 1; j++) {
      for (let k = -1; k <= 1; k++) {
        const [x, y] = [list.x[i] + k, list.y[i] + j];
        if (x < 1 || y < 1 || x >= across - 1 || y >= down - 1) continue;
        if (seen.at(x, y) >= 0) continue;
        seen.add(x, y);
        centers.push(x, y);
      }
    }
  }
  const many = centers.length / 2;
  const cells = new Int32Array(many * 9);
  const mean = new Float64Array(many * 3);
  const spread = new Float64Array(many * 6);
  for (let w = 0; w < many; w++) {
    let [mr, mg, mb] = [0, 0, 0];
    let [rr, rg, rb, gg, gb, bb] = [0, 0, 0, 0, 0, 0];
    for (let k = 0; k < 9; k++) {
      const at = list.at(
        centers[w * 2] + (k % 3) - 1,
        centers[w * 2 + 1] + Math.floor(k / 3) - 1,
      );
      cells[w * 9 + k] = at;
      const r = colors[at * 3];
      const g = colors[at * 3 + 1];
      const b = colors[at * 3 + 2];
      mr += r;
      mg += g;
      mb += b;
      rr += r * r;
      rg += r * g;
      rb += r * b;
      gg += g * g;
      gb += g * b;
      bb += b * b;
    }
    mr /= 9;
    mg /= 9;
    mb /= 9;
    const least = LEAST / 9;
    rr = rr / 9 - mr * mr + least;
    rg = rg / 9 - mr * mg;
    rb = rb / 9 - mr * mb;
    gg = gg / 9 - mg * mg + least;
    gb = gb / 9 - mg * mb;
    bb = bb / 9 - mb * mb + least;
    const a = gg * bb - gb * gb;
    const b = rb * gb - rg * bb;
    const c = rg * gb - rb * gg;
    const over = 1 / (rr * a + rg * b + rb * c);
    mean[w * 3] = mr;
    mean[w * 3 + 1] = mg;
    mean[w * 3 + 2] = mb;
    spread[w * 6] = a * over;
    spread[w * 6 + 1] = b * over;
    spread[w * 6 + 2] = c * over;
    spread[w * 6 + 3] = (rr * bb - rb * rb) * over;
    spread[w * 6 + 4] = (rg * rb - rr * gb) * over;
    spread[w * 6 + 5] = (rr * gg - rg * rg) * over;
  }
  return { many, cells, mean, spread };
}

/** What `values` are off the lines their windows make of them, added up at the first `open` cells. */
function offLines(
  { many, cells, mean, spread }: Windows,
  colors: Float64Array,
  values: Float64Array,
  open: number,
  out: Float64Array,
) {
  out.fill(0);
  for (let w = 0; w < many; w++) {
    let [sum, r, g, b] = [0, 0, 0, 0];
    const first = w * 9;
    for (let k = first; k < first + 9; k++) {
      const at = cells[k];
      const value = values[at];
      sum += value;
      r += value * colors[at * 3];
      g += value * colors[at * 3 + 1];
      b += value * colors[at * 3 + 2];
    }
    const middle = sum / 9;
    const [mr, mg, mb] = [mean[w * 3], mean[w * 3 + 1], mean[w * 3 + 2]];
    const cr = r / 9 - middle * mr;
    const cg = g / 9 - middle * mg;
    const cb = b / 9 - middle * mb;
    const s = w * 6;
    const lr = spread[s] * cr + spread[s + 1] * cg + spread[s + 2] * cb;
    const lg = spread[s + 1] * cr + spread[s + 3] * cg + spread[s + 4] * cb;
    const lb = spread[s + 2] * cr + spread[s + 4] * cg + spread[s + 5] * cb;
    const more = middle - lr * mr - lg * mg - lb * mb;
    for (let k = first; k < first + 9; k++) {
      const at = cells[k];
      if (at >= open) continue;
      out[at] +=
        values[at] -
        (lr * colors[at * 3] +
          lg * colors[at * 3 + 1] +
          lb * colors[at * 3 + 2] +
          more);
    }
  }
}

/** The cells to be found (`held`, the first `open`), so that they fit their windows' lines and `hold` best: by conjugate gradients. */
function* solve(
  list: CellList,
  open: number,
  colors: Float64Array,
  held: Float64Array,
  hold: Float64Array,
): Steps<void> {
  const windows = windowsOf(list, open, colors);
  yield;
  const { many } = list;
  const known = held.slice();
  known.fill(0, 0, open);
  const off = new Float64Array(open);
  offLines(windows, colors, known, open, off);
  const x = new Float64Array(many);
  x.set(hold);
  const pull = new Float64Array(open);
  offLines(windows, colors, x, open, pull);
  // How much each cell counts by itself, to go straighter to the answer.
  const own = new Float64Array(open).fill(HOLD + 1e-3);
  for (let k = 0; k < windows.many * 9; k++) {
    const at = windows.cells[k];
    if (at < open) own[at] += 0.8;
  }
  const rest = new Float64Array(open);
  const way = new Float64Array(many);
  let left = 0;
  for (let i = 0; i < open; i++) {
    // Held to it, and begun at it: that much falls away.
    rest[i] = -off[i] - pull[i];
    way[i] = rest[i] / own[i];
    left += rest[i] * way[i];
  }
  const first = left;
  for (let step = 0; step < MOST_STEPS; step++) {
    if (left <= ENOUGH * ENOUGH * first || left <= 1e-12) break;
    offLines(windows, colors, way, open, pull);
    let along = 0;
    for (let i = 0; i < open; i++) {
      pull[i] += HOLD * way[i];
      along += way[i] * pull[i];
    }
    const by = left / along;
    let next = 0;
    for (let i = 0; i < open; i++) {
      x[i] += by * way[i];
      rest[i] -= by * pull[i];
      next += (rest[i] * rest[i]) / own[i];
    }
    const again = next / left;
    left = next;
    for (let i = 0; i < open; i++) way[i] = rest[i] / own[i] + again * way[i];
    yield;
  }
  for (let i = 0; i < open; i++) held[i] = Math.min(1, Math.max(0, x[i]));
}

/** The lines from color to how much is in, fitted in five by five cells and evened over as many. */
function linesOf(
  list: CellList,
  colors: Float64Array,
  held: Float64Array,
): Float64Array {
  const { many } = list;
  // The cells round each, looked up once for both.
  const near = new Int32Array(many * 25);
  const counts = new Uint8Array(many);
  for (let i = 0; i < many; i++) {
    const [x, y] = [list.x[i], list.y[i]];
    let found = 0;
    for (let j = -2; j <= 2; j++) {
      for (let k = -2; k <= 2; k++) {
        const at = list.at(x + k, y + j);
        if (at >= 0) near[i * 25 + found++] = at;
      }
    }
    counts[i] = found;
  }
  const fitted = new Float64Array(many * 4);
  for (let i = 0; i < many; i++) {
    const found = counts[i];
    let [mr, mg, mb, ma] = [0, 0, 0, 0];
    let [rr, rg, rb, gg, gb, bb] = [0, 0, 0, 0, 0, 0];
    let [ar, ag, ab] = [0, 0, 0];
    for (let n = 0; n < found; n++) {
      const at = near[i * 25 + n];
      const r = colors[at * 3];
      const g = colors[at * 3 + 1];
      const b = colors[at * 3 + 2];
      const a = held[at];
      mr += r;
      mg += g;
      mb += b;
      ma += a;
      rr += r * r;
      rg += r * g;
      rb += r * b;
      gg += g * g;
      gb += g * b;
      bb += b * b;
      ar += a * r;
      ag += a * g;
      ab += a * b;
    }
    const one = 1 / found;
    mr *= one;
    mg *= one;
    mb *= one;
    ma *= one;
    rr = rr * one - mr * mr + EPS;
    rg = rg * one - mr * mg;
    rb = rb * one - mr * mb;
    gg = gg * one - mg * mg + EPS;
    gb = gb * one - mg * mb;
    bb = bb * one - mb * mb + EPS;
    ar = ar * one - ma * mr;
    ag = ag * one - ma * mg;
    ab = ab * one - ma * mb;
    const a = gg * bb - gb * gb;
    const b = rb * gb - rg * bb;
    const c = rg * gb - rb * gg;
    const over = 1 / (rr * a + rg * b + rb * c);
    const lr = (a * ar + b * ag + c * ab) * over;
    const lg =
      (b * ar + (rr * bb - rb * rb) * ag + (rg * rb - rr * gb) * ab) * over;
    const lb =
      (c * ar + (rg * rb - rr * gb) * ag + (rr * gg - rg * rg) * ab) * over;
    fitted[i * 4] = lr;
    fitted[i * 4 + 1] = lg;
    fitted[i * 4 + 2] = lb;
    fitted[i * 4 + 3] = ma - lr * mr - lg * mg - lb * mb;
  }
  const lines = new Float64Array(many * 4);
  for (let i = 0; i < many; i++) {
    const found = counts[i];
    let [r, g, b, more] = [0, 0, 0, 0];
    for (let n = 0; n < found; n++) {
      const at = near[i * 25 + n] * 4;
      r += fitted[at];
      g += fitted[at + 1];
      b += fitted[at + 2];
      more += fitted[at + 3];
    }
    lines[i * 4] = r / found;
    lines[i * 4 + 1] = g / found;
    lines[i * 4 + 2] = b / found;
    lines[i * 4 + 3] = more / found;
  }
  return lines;
}

/** What was found, as lines by cell. */
class Under implements Found {
  constructor(
    private readonly list: CellList,
    private readonly lines: Float64Array,
    private readonly cell: number,
  ) {}

  get bytes(): number {
    return this.list.bytes + this.lines.byteLength;
  }

  onto(pixels: PixelBlocks, box: PixelBox, where: Uint8Array, out: Uint8Array) {
    const { list, lines, cell } = this;
    const { across, down } = list;
    // Between the middles of four cells at a time.
    const first = (at: number) => Math.floor((at + 0.5) / cell - 0.5);
    /** The first pixel past middle `k`. */
    const begin = (k: number) => Math.ceil((k + 0.5) * cell - 0.5);
    const right = box.x + box.width;
    const bottom = box.y + box.height;
    const corners = new Float64Array(16);
    const along = new Float64Array(8);
    for (let cy = first(box.y); cy <= first(bottom - 1); cy++) {
      const y0 = Math.max(box.y, begin(cy));
      const y1 = Math.min(bottom, begin(cy + 1));
      const [upper, lower] = [Math.max(0, cy), Math.min(down - 1, cy + 1)];
      for (let cx = first(box.x); cx <= first(right - 1); cx++) {
        const x0 = Math.max(box.x, begin(cx));
        const x1 = Math.min(right, begin(cx + 1));
        const [l, r] = [Math.max(0, cx), Math.min(across - 1, cx + 1)];
        const [a, b, c, d] = [
          list.at(l, upper),
          list.at(r, upper),
          list.at(l, lower),
          list.at(r, lower),
        ];
        if (a < 0 || b < 0 || c < 0 || d < 0) continue;
        for (let n = 0; n < 4; n++) {
          corners[n] = lines[a * 4 + n];
          corners[4 + n] = lines[b * 4 + n] - lines[a * 4 + n];
          corners[8 + n] = lines[c * 4 + n];
          corners[12 + n] = lines[d * 4 + n] - lines[c * 4 + n];
        }
        for (let y = y0; y < y1; y++) {
          const v = (y + 0.5) / cell - 0.5 - cy;
          const row = (y - box.y) * box.width - box.x;
          const blockRow = Math.floor(y / READ);
          // This row's lines: at the left middles, and how they change to the right.
          for (let n = 0; n < 8; n++) {
            along[n] = corners[n] + (corners[8 + n] - corners[n]) * v;
          }
          for (let x = x0; x < x1; x++) {
            if (!where[row + x]) continue;
            const u = (x + 0.5) / cell - 0.5 - cx;
            const column = Math.floor(x / READ);
            const block = pixels.at(column, blockRow);
            const p =
              ((y - blockRow * READ) * pixels.wide(column) +
                x -
                column * READ) *
              4;
            out[row + x] = byte(
              (along[0] + along[4] * u) * block[p] +
                (along[1] + along[5] * u) * block[p + 1] +
                (along[2] + along[6] * u) * block[p + 2] +
                (along[3] + along[7] * u) * 255,
            );
          }
        }
      }
    }
  }
}
