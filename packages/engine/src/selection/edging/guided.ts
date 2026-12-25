import type { PixelBox } from '../../retouch/pixels';
import { type Cells, FULL, PER_CELL, SIDE } from './cells';
import type { NoiseTable } from './noise';
import type { PixelBlocks } from './pixels';
import { isLoud, type NoisyRows, quietly, quietReach, straysOf } from './quiet';
import { type Hull, putOn } from './rows';

/*
 * The guided filter (He, Sun and Tang), its guide the picture's color, set
 * right on a mask and worked out by cells: in each window of cells, the
 * straight line from color to how much is in that fits best; then the lines
 * themselves put on the picture's own pixels. A hair a pixel wide between
 * two cells comes out as its color says, though the mask had none of it. No
 * color of the thing or of the ground is ever settled on.
 */

/** Lines from color (0–1) to how much is in (0–1): red, green, blue and what is added, one a cell. */
export type Lines = {
  /** The cells they are of. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Pixels a side of a cell, and how many cells the picture has. */
  cell: number;
  across: number;
  down: number;
  data: Float64Array;
};

/** What the lines are fitted on: a picture and what is in by cells (`Cells`). */
export type CellGrid = Pick<Cells, 'across' | 'down' | 'cell' | 'block'>;

/** Numbers added up in a window: colors, their products, how much is in and that times each color. */
const SUMS = 13;

/** The box round `x`, `y`, `width`, `height` cells and `by` more, on the picture. */
function round(
  { across, down }: { across: number; down: number },
  x: number,
  y: number,
  width: number,
  height: number,
  by: number,
) {
  const left = Math.max(0, x - by);
  const top = Math.max(0, y - by);
  return {
    x: left,
    y: top,
    width: Math.min(across, x + width + by) - left,
    height: Math.min(down, y + height + by) - top,
  };
}

/**
 * The lines of the cells in a box: fitted in windows `reach` cells round
 * each, then the mean of those round it. `eps`: how much colors (0–1,
 * squared) have to differ in a window to tell anything.
 */
export function guidedLines(
  cells: CellGrid,
  box: { x: number; y: number; width: number; height: number },
  reach: number,
  eps: number,
): Lines {
  const { across, down, cell } = cells;
  const fit = round(cells, box.x, box.y, box.width, box.height, reach);
  const seen = round(cells, fit.x, fit.y, fit.width, fit.height, reach);
  const raw = new Float64Array(seen.width * seen.height * SUMS);
  const firstRow = Math.floor(seen.y / SIDE);
  const lastRow = Math.floor((seen.y + seen.height - 1) / SIDE);
  const first = Math.floor(seen.x / SIDE);
  const last = Math.floor((seen.x + seen.width - 1) / SIDE);
  for (let row = firstRow; row <= lastRow; row++) {
    const top = Math.max(seen.y, row * SIDE);
    const bottom = Math.min(seen.y + seen.height, (row + 1) * SIDE);
    for (let column = first; column <= last; column++) {
      const block = cells.block(column, row);
      const left = Math.max(seen.x, column * SIDE);
      const right = Math.min(seen.x + seen.width, (column + 1) * SIDE);
      for (let y = top; y < bottom; y++) {
        let i = ((y - row * SIDE) * SIDE + left - column * SIDE) * PER_CELL;
        let o = ((y - seen.y) * seen.width + left - seen.x) * SUMS;
        for (let x = left; x < right; x++, i += PER_CELL, o += SUMS) {
          const [r, g, b, a] = [
            block[i],
            block[i + 1],
            block[i + 2],
            block[i + 3],
          ];
          raw[o] = r;
          raw[o + 1] = g;
          raw[o + 2] = b;
          raw[o + 3] = r * r;
          raw[o + 4] = r * g;
          raw[o + 5] = r * b;
          raw[o + 6] = g * g;
          raw[o + 7] = g * b;
          raw[o + 8] = b * b;
          raw[o + 9] = a;
          raw[o + 10] = a * r;
          raw[o + 11] = a * g;
          raw[o + 12] = a * b;
        }
      }
    }
  }
  const sums = windowSums(raw, seen, fit, reach, SUMS);
  const fitted = new Float64Array(fit.width * fit.height * 4);
  for (let j = 0, p = 0; j < fit.height; j++) {
    const cy = fit.y + j;
    const high = Math.min(down - 1, cy + reach) - Math.max(0, cy - reach) + 1;
    for (let i = 0; i < fit.width; i++, p++) {
      const cx = fit.x + i;
      const many =
        high * (Math.min(across - 1, cx + reach) - Math.max(0, cx - reach) + 1);
      lineOf(sums, p * SUMS, many, eps, fitted, p * 4);
    }
  }
  return {
    ...box,
    cell,
    across,
    down,
    data: meanLines(fitted, fit, box, { across, down }, reach),
  };
}

type Box = { x: number; y: number; width: number; height: number };

/** Whole numbers added up in the window `reach` round each cell of `to`, the picture's edges cutting it. */
function windowSums(
  raw: Float64Array,
  from: Box,
  to: Box,
  reach: number,
  many: number,
): Float64Array {
  // Along the rows: whole numbers, so a running sum loses nothing.
  const rows = new Float64Array(to.width * from.height * many);
  const run = new Float64Array(many);
  const end = from.x + from.width;
  for (let y = 0; y < from.height; y++) {
    const line = y * from.width * many;
    run.fill(0);
    const begin = Math.max(from.x, to.x - reach);
    let next = begin;
    let first = begin;
    for (let i = 0; i < to.width; i++) {
      const cx = to.x + i;
      for (; next < end && next <= cx + reach; next++) {
        const at = line + (next - from.x) * many;
        for (let c = 0; c < many; c++) run[c] += raw[at + c];
      }
      for (; first < cx - reach; first++) {
        const at = line + (first - from.x) * many;
        for (let c = 0; c < many; c++) run[c] -= raw[at + c];
      }
      const out = (y * to.width + i) * many;
      for (let c = 0; c < many; c++) rows[out + c] = run[c];
    }
  }
  const span = to.width * many;
  const out = new Float64Array(span * to.height);
  const sums = new Float64Array(span);
  const bottom = from.y + from.height;
  let next = Math.max(from.y, to.y - reach);
  let first = next;
  for (let j = 0; j < to.height; j++) {
    const cy = to.y + j;
    for (; next < bottom && next <= cy + reach; next++) {
      const at = (next - from.y) * span;
      for (let k = 0; k < span; k++) sums[k] += rows[at + k];
    }
    for (; first < cy - reach; first++) {
      const at = (first - from.y) * span;
      for (let k = 0; k < span; k++) sums[k] -= rows[at + k];
    }
    out.set(sums, j * span);
  }
  return out;
}

/** The line that fits the colors and the mask added up in a window of `many` cells. */
function lineOf(
  sums: Float64Array,
  at: number,
  many: number,
  eps: number,
  out: Float64Array,
  to: number,
) {
  const one = 1 / (many * FULL);
  const two = one / FULL;
  const r = sums[at] * one;
  const g = sums[at + 1] * one;
  const b = sums[at + 2] * one;
  const m = sums[at + 9] * one;
  const rr = sums[at + 3] * two - r * r + eps;
  const rg = sums[at + 4] * two - r * g;
  const rb = sums[at + 5] * two - r * b;
  const gg = sums[at + 6] * two - g * g + eps;
  const gb = sums[at + 7] * two - g * b;
  const bb = sums[at + 8] * two - b * b + eps;
  const mr = sums[at + 10] * two - r * m;
  const mg = sums[at + 11] * two - g * m;
  const mb = sums[at + 12] * two - b * m;
  // The spread of the colors, turned round.
  const c0 = gg * bb - gb * gb;
  const c1 = rb * gb - rg * bb;
  const c2 = rg * gb - rb * gg;
  const over = 1 / (rr * c0 + rg * c1 + rb * c2);
  const x = (c0 * mr + c1 * mg + c2 * mb) * over;
  const y =
    (c1 * mr + (rr * bb - rb * rb) * mg + (rg * rb - rr * gb) * mb) * over;
  const z =
    (c2 * mr + (rg * rb - rr * gb) * mg + (rr * gg - rg * rg) * mb) * over;
  out[to] = x;
  out[to + 1] = y;
  out[to + 2] = z;
  out[to + 3] = m - x * r - y * g - z * b;
}

/** The mean of the lines `reach` cells round each cell of `to`: each added in the same order wherever it is worked out. */
function meanLines(
  lines: Float64Array,
  from: Box,
  to: Box,
  { across, down }: { across: number; down: number },
  reach: number,
): Float64Array {
  const rows = new Float64Array(to.width * from.height * 4);
  for (let y = 0; y < from.height; y++) {
    for (let i = 0; i < to.width; i++) {
      const cx = to.x + i;
      const begin = Math.max(0, cx - reach);
      const end = Math.min(across - 1, cx + reach);
      let [r, g, b, k] = [0, 0, 0, 0];
      let at = (y * from.width + begin - from.x) * 4;
      for (let x = begin; x <= end; x++, at += 4) {
        r += lines[at];
        g += lines[at + 1];
        b += lines[at + 2];
        k += lines[at + 3];
      }
      const o = (y * to.width + i) * 4;
      const one = 1 / (end - begin + 1);
      rows[o] = r * one;
      rows[o + 1] = g * one;
      rows[o + 2] = b * one;
      rows[o + 3] = k * one;
    }
  }
  const span = to.width * 4;
  const out = new Float64Array(span * to.height);
  for (let j = 0; j < to.height; j++) {
    const cy = to.y + j;
    const begin = Math.max(0, cy - reach);
    const end = Math.min(down - 1, cy + reach);
    const o = j * span;
    for (let y = begin; y <= end; y++) {
      const at = (y - from.y) * span;
      for (let k = 0; k < span; k++) out[o + k] += rows[at + k];
    }
    const one = 1 / (end - begin + 1);
    for (let k = 0; k < span; k++) out[o + k] *= one;
  }
  return out;
}

/** The cells whose lines the pixels of a box are read between. */
export function cellsRound(
  { x, y, width, height }: PixelBox,
  cell: number,
  { across, down }: { across: number; down: number },
): PixelBox {
  const least = (at: number) =>
    Math.max(0, Math.floor((at + 0.5) / cell - 0.5));
  const most = (at: number, many: number) =>
    Math.min(many - 1, Math.floor((at + 0.5) / cell - 0.5) + 1);
  const [left, top] = [least(x), least(y)];
  return {
    x: left,
    y: top,
    width: most(x + width - 1, across) - left + 1,
    height: most(y + height - 1, down) - top + 1,
  };
}

/** `lines` at the pixels of a box, read between the cells round each; `own`, their noise by cell. */
class Between implements NoisyRows {
  readonly cell: number;
  private readonly near: Int32Array;
  private readonly next: Int32Array;
  private readonly share: Float64Array;
  private readonly line: Float64Array;

  constructor(
    private readonly lines: Lines,
    /** The first pixel across, and how many. */
    private readonly left: number,
    width: number,
    private readonly own: Float64Array = NONE,
  ) {
    const { x, cell, across } = lines;
    this.cell = cell;
    this.near = new Int32Array(width);
    this.next = new Int32Array(width);
    this.share = new Float64Array(width);
    for (let i = 0; i < width; i++) {
      const at = Math.min(
        across - 1,
        Math.max(0, (left + i + 0.5) / cell - 0.5),
      );
      const c = Math.floor(at);
      this.near[i] = (c - x) * 4;
      this.next[i] = (Math.min(across - 1, c + 1) - x) * 4;
      this.share[i] = at - c;
    }
    this.line = new Float64Array(lines.width * 4);
  }

  row(py: number, from: number, to: number, out: Float64Array) {
    const { near, next, share, line, left } = this;
    const { data, y, width, cell, down } = this.lines;
    const span = width * 4;
    const at = Math.min(down - 1, Math.max(0, (py + 0.5) / cell - 0.5));
    const cy = Math.floor(at);
    const v = at - cy;
    const upper = (cy - y) * span;
    const lower = (Math.min(down - 1, cy + 1) - y) * span;
    const [begin, end] = [from - left, to - left];
    for (let k = near[begin]; k < next[end - 1] + 4; k++) {
      line[k] = data[upper + k] + (data[lower + k] - data[upper + k]) * v;
    }
    for (let i = begin, o = 0; i < end; i++, o += 4) {
      const [a, b, u] = [near[i], next[i], share[i]];
      out[o] = line[a] + (line[b] - line[a]) * u;
      out[o + 1] = line[a + 1] + (line[b + 1] - line[a + 1]) * u;
      out[o + 2] = line[a + 2] + (line[b + 2] - line[a + 2]) * u;
      out[o + 3] = line[a + 3] + (line[b + 3] - line[a + 3]) * u;
    }
  }

  strays(py: number, from: number, to: number, out: Float64Array) {
    const { near, next, share, line, left, own } = this;
    const { y, width, cell, down } = this.lines;
    const at = Math.min(down - 1, Math.max(0, (py + 0.5) / cell - 0.5));
    const cy = Math.floor(at);
    const v = at - cy;
    const upper = (cy - y) * width;
    const lower = (Math.min(down - 1, cy + 1) - y) * width;
    const [begin, end] = [from - left, to - left];
    const last = next[end - 1] / 4;
    for (let k = near[begin] / 4; k <= last; k++) {
      line[k] = own[upper + k] + (own[lower + k] - own[upper + k]) * v;
    }
    for (let i = begin, o = 0; i < end; i++, o++) {
      const [a, b] = [near[i] / 4, next[i] / 4];
      out[o] = line[a] + (line[b] - line[a]) * share[i];
    }
  }
}

const NONE = new Float64Array(0);

/** The noise in what the lines say of their own cells' colors. */
function noiseIn(
  { x, y, width, data }: Lines,
  cells: CellGrid,
  by: NoiseTable,
) {
  return straysOf(data.length / 4, by, (i, into) => {
    const [cx, cy] = [x + (i % width), y + Math.floor(i / width)];
    const block = cells.block(Math.floor(cx / SIDE), Math.floor(cy / SIDE));
    const at = ((cy % SIDE) * SIDE + (cx % SIDE)) * PER_CELL;
    for (let c = 0; c < 3; c++) {
      into[c] = data[i * 4 + c];
      into[3 + c] = block[at + c] / FULL;
    }
  });
}

/**
 * The lines of the cells the pixels of a box are read between: with room
 * round it, where the photo's noise is to be taken out of what they say.
 */
export function linesFor(
  cells: CellGrid,
  box: PixelBox,
  reach: number,
  eps: number,
  room: number,
): Lines {
  return guidedLines(
    cells,
    cellsRound(
      {
        x: Math.max(0, box.x - room),
        y: Math.max(0, box.y - room),
        width: box.width + 2 * room,
        height: box.height + 2 * room,
      },
      cells.cell,
      cells,
    ),
    reach,
    eps,
  );
}

/**
 * How much of each pixel of `box` its color says is in, a byte into `out`
 * (the box's own rows) where `where`, its rows told by `hull`, isn't 0, the
 * photo's noise taken out of it; where much was, `where` is made less (`quiet.ts`). The lines are to
 * reach `quietReach` past the box.
 */
export function ontoNoisyPixels(
  lines: Lines,
  cells: CellGrid,
  pixels: PixelBlocks,
  noise: NoiseTable | null,
  box: PixelBox,
  where: Uint8Array,
  out: Uint8Array,
  hull: Hull,
): void {
  const found = noise && noiseIn(lines, cells, noise);
  if (!found || !isLoud(found.most)) {
    putOn(new Between(lines, box.x, box.width), pixels, box, where, out, hull);
    return;
  }
  const room = quietReach(lines.cell);
  const left = Math.max(0, box.x - room);
  const right = Math.min(pixels.size.width, box.x + box.width + room);
  const rows = new Between(lines, left, right - left, found.strays);
  quietly(rows, pixels, box, where, out, hull);
}

/**
 * How much of each pixel of `box` its color says is in, read between the
 * lines of the cells round it: a byte into `out` (the box's own rows) where
 * `where` isn't 0; or, into words, as finely as cells hold it (`FULL`).
 */
export const ontoPixels = (
  lines: Lines,
  pixels: PixelBlocks,
  box: PixelBox,
  where: Uint8Array,
  out: Uint8Array | Uint16Array,
): void => putOn(new Between(lines, box.x, box.width), pixels, box, where, out);
