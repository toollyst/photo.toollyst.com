import type { PixelBox } from '../../retouch/pixels';
import type { NoiseTable } from './noise';
import { eachRun, type PixelBlocks } from './pixels';
import { byte } from './plane';
import { type Hull, hullOf, type LineRows } from './rows';

/*
 * How much of each pixel is in, told by lines from color, without the
 * photo's noise in it. A line is found on the mean colors of cells, which
 * have next to none, and put on the pixels as they are, which have all of
 * it: a pixel off by its noise is in by so much more or less, the more the
 * nearer the colors of the thing and its ground (√(aᵀΣa): the line, the
 * noise). As much and no more is taken out where nothing varies by more
 * than that (a local Wiener filter); a hair does, and stays. Where much of
 * it was taken out the colors can hardly tell, and the mask as it was
 * counts again. The photo itself is never changed.
 *
 * Every window is a square of so many pixels round each pixel, and all that
 * is added up is whole numbers: whatever box is worked out, it says the same.
 */

/** Lines with the photo's noise in what they say, squared (of 0–1): one a cell, read between them as they are. */
export type NoisyRows = LineRows & {
  strays(y: number, from: number, to: number, out: Float64Array): void;
};

/** Pixels to a side of the window something varies in, from its middle. */
const NEAR = 3;
/** The noise in how much is in under which nothing is done, and from which all is (0–1). */
const LEAST = 0.008;
const ALL = 0.016;
/** How many times the noise what varies has to be, to be any of the thing. */
const TIMES = 3;
/** Past this much taken out the mask as it was begins to count, and half does so much farther. */
const TAKEN = 0.03;
const HALF = 0.04;

const LEAST2 = LEAST * LEAST;
/** Less noise than this is not looked at for what was taken out of it. */
const LITTLE2 = (TAKEN * TAKEN) / 4;

/** The noise in what lines say of colors as those of some cells are (0–1), squared; `most`, of all of them. */
export function straysOf(
  many: number,
  noise: NoiseTable,
  /** Puts cell `i`'s line and color into `into`: red, green and blue of each. */
  cell: (i: number, into: Float64Array) => void,
): { strays: Float64Array; most: number } {
  const { spreads } = noise;
  const strays = new Float64Array(many);
  const of = new Float64Array(6);
  let most = 0;
  for (let i = 0; i < many; i++) {
    cell(i, of);
    const [r, g, b] = of;
    const s = Math.round((255 * (of[3] + of[4] + of[5])) / 3) * 6;
    const stray =
      r * (r * spreads[s] + 2 * (g * spreads[s + 1] + b * spreads[s + 2])) +
      g * (g * spreads[s + 3] + 2 * b * spreads[s + 4]) +
      b * b * spreads[s + 5];
    strays[i] = stray > 0 ? Math.min(2, stray) : 0;
    if (strays[i] > most) most = strays[i];
  }
  return { strays, most };
}

/** Whether there is any noise worth taking out, `most` being the most of it anywhere. */
export const isLoud = (most: number) => most > LEAST2;

/** Pixels each side of the window what was taken out is evened in: about a cell. */
const windowOf = (cell: number) => Math.max(1, Math.round(cell / 2));

/** Pixels past a box that are looked at too. */
export const quietReach = (cell: number) => windowOf(cell) + NEAR;

/** A pixel's values as whole numbers: 0–255 in so many steps, and a square of 0–1. */
const FINE = 256;
const UNIT = 255 * FINE;
const FARTHEST = 4 * UNIT;
const SQUARED = 2 ** 30;

const noneOf = (rows: number): Hull => ({
  begin: new Int32Array(rows),
  end: new Int32Array(rows),
});

/** From the first to the last asked in any row `down` round each, with `across` more each way, on the box. */
function wider(
  { begin, end }: Hull,
  down: number,
  across: number,
  width: number,
): Hull {
  const rows = begin.length;
  const out = noneOf(rows);
  for (let y = 0; y < rows; y++) {
    let [least, most] = [width, 0];
    const last = Math.min(rows - 1, y + down);
    for (let j = Math.max(0, y - down); j <= last; j++) {
      if (begin[j] >= end[j]) continue;
      if (begin[j] < least) least = begin[j];
      if (end[j] > most) most = end[j];
    }
    if (most <= least) continue;
    out.begin[y] = Math.max(0, least - across);
    out.end[y] = Math.min(width, most + across);
  }
  return out;
}

/** Both of two, from the first of either to the last. */
function both(a: Hull, b: Hull): Hull {
  const out = { begin: a.begin.slice(), end: a.end.slice() };
  for (let y = 0; y < out.begin.length; y++) {
    if (b.begin[y] >= b.end[y]) continue;
    const none = a.begin[y] >= a.end[y];
    out.begin[y] = none ? b.begin[y] : Math.min(a.begin[y], b.begin[y]);
    out.end[y] = none ? b.end[y] : Math.max(a.end[y], b.end[y]);
  }
  return out;
}

/** Room to add up in, kept from one box to the next. */
const rooms: Float64Array[] = [];
function roomOf(which: number, length: number): Float64Array {
  const room = rooms[which];
  if (room && room.length >= length) return room;
  rooms[which] = new Float64Array(length);
  return rooms[which];
}

/**
 * Whole numbers added up in the square `by` pixels round each one asked
 * for, the box's sides cutting it, and their squares too when there is
 * somewhere to put them. Those of `from` have to be there `by` past what is
 * asked.
 */
function squares(
  from: Float64Array,
  width: number,
  wanted: Hull,
  by: number,
  out: Float64Array,
  outSquared: Float64Array | null = null,
) {
  const height = wanted.begin.length;
  const across = roomOf(0, width * height);
  const sums = roomOf(1, width).fill(0, 0, width);
  const acrossSquared = outSquared && roomOf(2, width * height);
  const sumsSquared = roomOf(3, width).fill(0, 0, width);
  // Each row is added up along where any row it counts for is asked.
  const { begin, end } = wider(wanted, by, 0, width);
  /** Adds row `y` up along, and to the columns. */
  const add = (y: number) => {
    const row = y * width;
    const last = end[y];
    let [sum, squared] = [0, 0];
    let p = row + Math.max(0, begin[y] - by);
    const before = row + Math.min(width, begin[y] + by);
    for (; p < before; p++) {
      sum += from[p];
      squared += from[p] * from[p];
    }
    for (let x = begin[y]; x < last; x++) {
      if (x + by < width) {
        const value = from[row + x + by];
        sum += value;
        squared += value * value;
      }
      across[row + x] = sum;
      sums[x] += sum;
      if (acrossSquared) {
        acrossSquared[row + x] = squared;
        sumsSquared[x] += squared;
      }
      if (x >= by) {
        const value = from[row + x - by];
        sum -= value;
        squared -= value * value;
      }
    }
  };
  /** Takes it away again. */
  const drop = (y: number) => {
    const row = y * width;
    for (let x = begin[y]; x < end[y]; x++) sums[x] -= across[row + x];
    if (!acrossSquared) return;
    for (let x = begin[y]; x < end[y]; x++) {
      sumsSquared[x] -= acrossSquared[row + x];
    }
  };
  for (let y = 0, next = 0; y < height; y++) {
    for (; next < height && next <= y + by; next++) {
      if (begin[next] < end[next]) add(next);
    }
    if (y > by) drop(y - by - 1);
    const row = y * width;
    const last = wanted.end[y];
    for (let x = wanted.begin[y]; x < last; x++) out[row + x] = sums[x];
    if (!outSquared) continue;
    for (let x = wanted.begin[y]; x < last; x++) {
      outSquared[row + x] = sumsSquared[x];
    }
  }
}

/** How many of a side of `long` are within `by` of each place along it. */
const counted = (long: number, by: number) =>
  Int32Array.from(
    { length: long },
    (_, at) => Math.min(long - 1, at + by) - Math.max(0, at - by) + 1,
  );

/** Pixels a side a box is worked out at once by, at least. */
const AT_ONCE = 256;

/**
 * How much of each pixel of `box` is in, a byte into `out` (the box's own
 * rows) where `where`, its rows told by `hull`, isn't 0. `where` is made less
 * where the mask as it was is to count, unless it is only read (`keeps`).
 */
export function quietly(
  lines: NoisyRows,
  pixels: PixelBlocks,
  box: PixelBox,
  where: Uint8Array,
  out: Uint8Array,
  hull: Hull = hullOf(where, box),
  keeps = false,
): void {
  const ask = { lines, pixels, box, where, out, hull, keeps };
  const side = Math.max(AT_ONCE, 8 * quietReach(lines.cell));
  for (let y = 0; y < box.height; y += side) {
    for (let x = 0; x < box.width; x += side) {
      const width = Math.min(side, box.width - x);
      piece(ask, x, y, width, Math.min(side, box.height - y));
    }
  }
}

type Ask = {
  lines: NoisyRows;
  pixels: PixelBlocks;
  box: PixelBox;
  where: Uint8Array;
  out: Uint8Array;
  hull: Hull;
  keeps: boolean;
};

/** The part of what is asked from `left`, `top` of its box on. */
function piece(
  { lines, pixels, box: all, where, out, hull, keeps }: Ask,
  left: number,
  top: number,
  across: number,
  down: number,
) {
  const box = { x: all.x + left, y: all.y + top, width: across, height: down };
  const first = top * all.width + left;
  const wide = all.width;
  const reach = quietReach(lines.cell);
  const window = windowOf(lines.cell);
  const { size } = pixels;
  // The box with all that is looked at round it, as far as the photo goes.
  const x0 = Math.max(0, box.x - reach);
  const y0 = Math.max(0, box.y - reach);
  const width = Math.min(size.width, box.x + box.width + reach) - x0;
  const height = Math.min(size.height, box.y + box.height + reach) - y0;
  const many = width * height;
  const wanted = noneOf(height);
  /** Where any noise is worth taking out, and where so much that the mask may count again. */
  const loud = noneOf(height);
  const lost = noneOf(height);
  const strays = roomOf(4, many);
  const line = roomOf(5, width * 4);
  let some = false;
  for (let j = 0; j < box.height; j++) {
    const begin = Math.max(0, hull.begin[top + j] - left);
    const end = Math.min(box.width, hull.end[top + j] - left);
    if (begin >= end) continue;
    const y = box.y + j - y0;
    const from = begin + box.x - x0;
    wanted.begin[y] = from;
    wanted.end[y] = end + box.x - x0;
    some = true;
    lines.strays(y0 + y, box.x + begin, box.x + end, line);
    let [a, b, c, d] = [-1, 0, -1, 0];
    for (let i = 0; i < end - begin; i++) {
      const stray = line[i];
      if (stray <= LEAST2) continue;
      if (a < 0) a = i;
      b = i + 1;
      if (stray <= LITTLE2) continue;
      if (c < 0) c = i;
      d = i + 1;
    }
    if (a >= 0) {
      loud.begin[y] = from + a;
      loud.end[y] = from + b;
    }
    if (c >= 0 && !keeps) {
      lost.begin[y] = from + c;
      lost.end[y] = from + d;
    }
  }
  if (!some) return;
  const told = both(loud, wider(lost, window, window, width));
  const valued = both(wanted, wider(told, NEAR, NEAR, width));

  // How much is in as the lines say, and the noise in it.
  const values = roomOf(6, many);
  const words = roomOf(7, many);
  for (let y = 0; y < height; y++) {
    const [begin, end] = [valued.begin[y], valued.end[y]];
    if (begin >= end) continue;
    lines.row(y0 + y, x0 + begin, x0 + end, line);
    const row = y * width;
    eachRun(pixels, y0 + y, x0 + begin, x0 + end, (square, p, from, to) => {
      let at = row + from - x0;
      let i = p;
      let o = (from - x0 - begin) * 4;
      for (let x = from; x < to; x++, at++, i += 4, o += 4) {
        const value =
          line[o] * square[i] +
          line[o + 1] * square[i + 1] +
          line[o + 2] * square[i + 2] +
          line[o + 3] * 255;
        values[at] = value;
        const whole = Math.floor(value * FINE + 0.5);
        words[at] =
          whole > FARTHEST ? FARTHEST : whole < -FARTHEST ? -FARTHEST : whole;
      }
    });
    const [from, to] = [told.begin[y], told.end[y]];
    if (from >= to) continue;
    lines.strays(y0 + y, x0 + from, x0 + to, line);
    for (let x = from, i = 0; x < to; x++, i++) strays[row + x] = line[i];
  }

  // How much of what varies round a pixel is only noise.
  const means = roomOf(8, many);
  const swings = roomOf(9, many);
  squares(words, width, told, NEAR, means, swings);
  const shares = roomOf(10, many);
  const rests = roomOf(11, many);
  const nearAcross = counted(width, NEAR);
  const nearDown = counted(height, NEAR);
  for (let y = 0; y < height; y++) {
    const last = y * width + told.end[y];
    let x = told.begin[y];
    for (let p = y * width + x; p < last; p++, x++) {
      const one = 1 / (nearAcross[x] * nearDown[y]);
      const mean = means[p] * one;
      const swing = (swings[p] * one - mean * mean) / (UNIT * UNIT);
      const stray = strays[p];
      const share = (TIMES * stray) / (swing > 1e-9 ? swing : 1e-9);
      means[p] = mean / FINE;
      shares[p] = share < 1 ? share : 1;
      rests[p] = Math.floor((share < 1 ? share * stray : stray) * SQUARED);
    }
  }
  const taken = roomOf(12, many);
  squares(rests, width, lost, window, taken);
  const roundAcross = counted(width, window);
  const roundDown = counted(height, window);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    const to = first + (y0 + y - box.y) * wide + x0 - box.x;
    const [from, end] = [loud.begin[y], loud.end[y]];
    for (let x = wanted.begin[y]; x < wanted.end[y]; x++) {
      if (!where[to + x]) continue;
      const value = values[row + x];
      if (x < from || x >= end || strays[row + x] <= LEAST2) {
        out[to + x] = byte(value);
        continue;
      }
      const stray = Math.sqrt(strays[row + x]);
      const goes = stray < ALL ? (stray - LEAST) / (ALL - LEAST) : 1;
      out[to + x] = byte(
        value + shares[row + x] * goes * (means[row + x] - value),
      );
      if (x < lost.begin[y] || x >= lost.end[y]) continue;
      const many = roundAcross[x] * roundDown[y];
      const mean = taken[row + x] / (SQUARED * many);
      const gone = Math.sqrt(mean) - TAKEN;
      if (gone > 0) {
        where[to + x] = byte(where[to + x] / (1 + (gone / HALF) ** 2));
      }
    }
  }
}
