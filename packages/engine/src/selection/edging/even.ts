import type { PixelBox } from '../../retouch/pixels';
import { blurInts, blurReach } from './boxes';
import { alongRow, RowRoom, upAndDown } from './nearest';
import {
  byte,
  type MaskPart,
  SQUARE,
  type Steps,
  type Stretches,
  squaresOf,
  stretchesNear,
} from './plane';

/*
 * A jagged edge evened, as soft as it was: how far each pixel is from the
 * half line (in more than 0, out less) is evened out over the amount, and
 * the pixel takes the mask from as far along the way to the edge as that
 * moved it. The mask is only read from another place, never blurred, so
 * a hair's soft end stays as soft.
 */

/** The way to the edge is told in this share of a pixel. */
const FINE = 32;
/** Evened by more than this many pixels, the rest is worked out by larger cells. */
const MOST = 240;
/** Rows between two rests, and pixels a side of a tile. */
const ROWS = 256;
const TILE = 512;

const sigmaOf = (amount: number) => amount / 2;
/**
 * Farther from the edge than this, how far no longer matters. A pixel is
 * moved in full to half of it, and not at all from three quarters on: what
 * it is evened with has to be nearer than that.
 */
const farOf = (sigma: number) => Math.ceil(sigma * 6) + 2;
/** How much of its move a pixel `way` from the edge makes, of `far` (in the same). */
const partOfMove = (way: number, far: number) =>
  Math.min(1, Math.max(0, 3 - (4 * Math.abs(way)) / far));

/** Pixels past a pixel that evening by `amount` looks at. */
export function evenReach(amount: number): number {
  if (!(amount > 0)) return 0;
  const first = sigmaOf(Math.min(amount, MOST));
  const own = (sigma: number) => farOf(sigma) + blurReach(sigma) + 8;
  return amount > MOST
    ? own(first) + Math.ceil(own(sigmaOf(amount)) * 1.1)
    : own(first);
}

/** No way is told for a pixel. */
const UNTOLD = 127;

/**
 * Where between the pixels the edge goes: how far a pixel at it is from
 * where the mask is half, along the way it slopes, in `FINE`ths; less than 0
 * out. Of an edge a pixel wide or many, as they are drawn.
 */
function wayHere(
  { data, width, height }: MaskPart,
  x: number,
  y: number,
): number {
  const at = (px: number, py: number) =>
    data[
      Math.min(height - 1, Math.max(0, py)) * width +
        Math.min(width - 1, Math.max(0, px))
    ];
  const gx =
    at(x + 1, y - 1) -
    at(x - 1, y - 1) +
    2 * (at(x + 1, y) - at(x - 1, y)) +
    at(x + 1, y + 1) -
    at(x - 1, y + 1);
  const gy =
    at(x - 1, y + 1) -
    at(x - 1, y - 1) +
    2 * (at(x, y + 1) - at(x, y - 1)) +
    at(x + 1, y + 1) -
    at(x + 1, y - 1);
  const [ax, ay] = [Math.abs(gx), Math.abs(gy)];
  if (!ax && !ay) return UNTOLD;
  // Along the row or the column it slopes more: all that is in some pixels,
  // of what there is before and after them.
  const [dx, dy] = ax >= ay ? [gx > 0 ? 1 : -1, 0] : [0, gy > 0 ? 1 : -1];
  const slant = Math.max(ax, ay) / Math.sqrt(ax * ax + ay * ay);
  const on = (by: number) => at(x + by * dx, y + by * dy);
  const [low, mid, high] = [on(-1), on(0), on(1)];
  const [low2, high2] = [on(-2), on(2)];
  const rise = (high + high2 - low - low2) / 2;
  const way = (low + mid + high - 382.5) / rise;
  if (rise >= 1 && way < 0.45 && way > -0.45) {
    return Math.round(way * slant * FINE);
  }
  // Farther from it than half a pixel, not all of a hard edge is in three.
  const [low3, high3] = [on(-3), on(3)];
  if (low3 > low2 || low2 > low || low > mid) return UNTOLD;
  if (mid > high || high > high2 || high2 > high3) return UNTOLD;
  const wide = (high2 + high3 - low2 - low3) / 2;
  if (wide < 1) return UNTOLD;
  const more = (low2 + low + mid + high + high2 - 637.5) / wide;
  return more > 1.5 || more < -1.5 ? UNTOLD : Math.round(more * slant * FINE);
}

/** `wayHere` of every pixel with one on the other side of the edge next to it. */
function tellEdge(mask: MaskPart, stretches: Stretches): Int8Array {
  const { data, width, height } = mask;
  const told = new Int8Array(width * height).fill(UNTOLD);
  for (let y = 0; y < height; y++) {
    const spans = stretches[Math.floor(y / SQUARE)];
    const upper = y ? -width : 0;
    const lower = y + 1 < height ? width : 0;
    for (let k = 0; k < spans.length; k += 2) {
      for (let x = spans[k]; x < spans[k + 1]; x++) {
        const p = y * width + x;
        const before = x ? -1 : 0;
        const after = x + 1 < width ? 1 : 0;
        const own = data[p] >> 7;
        if (
          own === data[p + before] >> 7 &&
          own === data[p + after] >> 7 &&
          own === data[p + upper] >> 7 &&
          own === data[p + lower] >> 7 &&
          own === data[p + upper + before] >> 7 &&
          own === data[p + upper + after] >> 7 &&
          own === data[p + lower + before] >> 7 &&
          own === data[p + lower + after] >> 7
        ) {
          continue;
        }
        told[p] = wayHere(mask, x, y);
      }
    }
  }
  return told;
}

/**
 * How far each pixel is from the edge, in `FINE`ths of a pixel: more than 0
 * in, less out, no farther than `far` pixels. Told by the nearest pixel on
 * its other side, and by how far that one is from it itself.
 */
function* waysToEdge(
  mask: MaskPart,
  far: number,
  stretches: Stretches,
): Steps<Int16Array> {
  const { data, width, height } = mask;
  const told = tellEdge(mask, stretches);
  yield;
  const none = far * far;
  const most = Math.round((far - 0.5) * FINE);
  const ways = new Int16Array(width * height);
  const down = new Uint16Array(width * height);
  const near = new Int32Array(width);
  const which = new Int32Array(width);
  const room = new RowRoom(width);
  // The pixels out by how far what is in is, then those in.
  for (const side of ['in', 'out'] as const) {
    const sign = side === 'in' ? -1 : 1;
    const there = side === 'in' ? 1 : 0;
    yield* upAndDown(mask, side, 128, far, stretches, down);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      const spans = stretches[Math.floor(y / SQUARE)];
      for (let k = 0; k < spans.length; k += 2) {
        const begin = row + spans[k];
        const long = spans[k + 1] - spans[k];
        alongRow(down, begin, long, far, near, none, room, which);
        for (let i = 0, p = begin; i < long; i++, p++) {
          if (!near[i]) continue;
          if (near[i] === none) {
            ways[p] = sign * most;
            continue;
          }
          if (told[p] !== UNTOLD) {
            ways[p] = told[p];
            continue;
          }
          const column = begin + which[i];
          const by = down[column] * width;
          const up = column - by;
          const at = up >= 0 && data[up] >> 7 === there ? up : column + by;
          const own = told[at];
          const past = own === UNTOLD ? FINE / 2 : Math.abs(own);
          const way = Math.round(Math.sqrt(near[i]) * FINE) - past;
          ways[p] = sign * Math.min(most, Math.max(0, way));
        }
      }
      if (y % ROWS === ROWS - 1) yield;
    }
  }
  // Where there is no edge near, all is as far as it goes.
  for (let y = 0; y < height; y++) {
    const spans = stretches[Math.floor(y / SQUARE)];
    const row = y * width;
    for (let k = 0, x = 0; x < width; k += 2) {
      const end = k < spans.length ? spans[k] : width;
      if (end > x) {
        ways.fill(data[row + x] >= 128 ? most : -most, row + x, row + end);
      }
      x = k < spans.length ? spans[k + 1] : width;
    }
  }
  return ways;
}

/** The ways to the edge evened out, by cells of `cell` pixels: `EVEN` times finer than the ways. */
type Evened = {
  data: Int32Array;
  cell: number;
  /** The cells it is of, from the picture's corner. */
  x: number;
  y: number;
  width: number;
  height: number;
};
const EVEN = 8;

/** The cells a spread is told by: small ones are the pixels. */
const cellOf = (sigma: number) => Math.max(1, Math.floor(sigma / 6));

/** Evened out over a box of the pixels at hand (`box`, in the part's own). */
function evenedOut(
  ways: Int16Array,
  { x, y, width, height }: MaskPart,
  sigma: number,
  box: { left: number; top: number; right: number; bottom: number },
): Evened {
  const cell = cellOf(sigma);
  const room = blurReach(sigma / cell) + 2;
  const least = (at: number, from: number) =>
    Math.max(Math.floor(from / cell), Math.floor((from + at) / cell) - room);
  const most = (at: number, from: number, long: number) =>
    Math.min(
      Math.ceil((from + long) / cell),
      Math.ceil((from + at) / cell) + room,
    );
  const [left, top] = [least(box.left, x), least(box.top, y)];
  const across = most(box.right, x, width) - left;
  const down = most(box.bottom, y, height) - top;
  const data = new Int32Array(across * down);
  if (cell === 1) {
    for (let j = 0, o = 0; j < down; j++) {
      let p = (top + j - y) * width + left - x;
      for (let i = 0; i < across; i++, o++, p++) data[o] = ways[p] * EVEN;
    }
  } else {
    const begins = Int32Array.from({ length: across + 1 }, (_, i) =>
      Math.min(width, Math.max(0, (left + i) * cell - x)),
    );
    for (let j = 0; j < down; j++) {
      const from = Math.max(0, (top + j) * cell - y);
      const end = Math.min(height, (top + j + 1) * cell - y);
      for (let i = 0; i < across; i++) {
        let sum = 0;
        for (let py = from; py < end; py++) {
          const row = py * width;
          for (let p = row + begins[i]; p < row + begins[i + 1]; p++) {
            sum += ways[p];
          }
        }
        const many = (begins[i + 1] - begins[i]) * (end - from);
        data[j * across + i] = Math.round((sum * EVEN) / many);
      }
    }
  }
  blurInts(data, across, down, sigma / cell);
  return { data, cell, x: left, y: top, width: across, height: down };
}

/** What was evened, read between its cells at a pixel of the picture. */
function evenAt(
  { data, cell, x, y, width, height }: Evened,
  px: number,
  py: number,
): number {
  const fx = Math.min(width - 1, Math.max(0, (px + 0.5) / cell - 0.5 - x));
  const fy = Math.min(height - 1, Math.max(0, (py + 0.5) / cell - 0.5 - y));
  const [cx, cy] = [Math.floor(fx), Math.floor(fy)];
  const [u, v] = [fx - cx, fy - cy];
  const next = Math.min(width - 1, cx + 1);
  const upper = cy * width;
  const lower = Math.min(height - 1, cy + 1) * width;
  const over = data[upper + cx] + (data[upper + next] - data[upper + cx]) * u;
  const under = data[lower + cx] + (data[lower + next] - data[lower + cx]) * u;
  return (over + (under - over) * v) / EVEN;
}

/**
 * Which way the edge is from a pixel, from the ways of the five by five
 * round it: a step toward in, a pixel long along a straight edge, shorter
 * where two edges are as near.
 */
function toward(
  ways: Int16Array,
  width: number,
  height: number,
  x: number,
  y: number,
  out: Float64Array,
) {
  let [dx, dy] = [0, 0];
  if (x >= 2 && y >= 2 && x < width - 2 && y < height - 2) {
    let p = (y - 2) * width + x;
    for (let j = -2; j <= 2; j++, p += width) {
      const [a, b, c, d, e] = [
        ways[p - 2],
        ways[p - 1],
        ways[p],
        ways[p + 1],
        ways[p + 2],
      ];
      dx += 2 * (e - a) + d - b;
      dy += j * (a + b + c + d + e);
    }
  } else {
    for (let j = -2; j <= 2; j++) {
      const row = Math.min(height - 1, Math.max(0, y + j)) * width;
      for (let i = -2; i <= 2; i++) {
        const way = ways[row + Math.min(width - 1, Math.max(0, x + i))];
        dx += i * way;
        dy += j * way;
      }
    }
  }
  // Fifty: what a slope of one adds up to.
  const [gx, gy] = [dx / (50 * FINE), dy / (50 * FINE)];
  const long = Math.sqrt(gx * gx + gy * gy);
  const by = long > 1 ? 1 / long : 1;
  out[0] = gx * by;
  out[1] = gy * by;
}

/** The mask read between its pixels, `x`, `y` in its own. */
function between({ data, width, height }: MaskPart, x: number, y: number) {
  const px = Math.min(width - 1, Math.max(0, x));
  const py = Math.min(height - 1, Math.max(0, y));
  const i = Math.min(width - 2, Math.floor(px));
  const j = Math.min(height - 2, Math.floor(py));
  if (i < 0 || j < 0) return data[Math.round(py) * width + Math.round(px)];
  const [u, v] = [px - i, py - j];
  const p = j * width + i;
  const over = data[p] + (data[p + 1] - data[p]) * u;
  const under = data[p + width] + (data[p + width + 1] - data[p + width]) * u;
  return over + (under - over) * v;
}

/** How far a pixel goes toward in (or, less than 0, out), in pixels; 0 too far from the edge to tell. */
function moveOf(way: number, even: number, far: number): number {
  const by = ((even - way) / FINE) * partOfMove(way, far * FINE);
  return by < 0.03 && by > -0.03 ? 0 : by;
}

/** Evened by up to `MOST` pixels: every pixel's own way. */
function* finely(
  mask: MaskPart,
  sigma: number,
  only: PixelBox,
): Steps<Uint8Array> {
  const { width, height, x, y } = mask;
  const out = new Uint8Array(mask.data);
  const far = farOf(sigma);
  const squares = squaresOf(mask);
  yield;
  const near = stretchesNear(squares, width, far);
  const ways = yield* waysToEdge(mask, far, near);
  // Evened, a way changes by less than this: no pixel is moved farther.
  const stretches = stretchesNear(squares, width, sigma * 1.3 + 2);
  yield;
  const most = far * FINE * 0.75;
  const step = new Float64Array(2);
  const [endX, endY] = [only.x + only.width - x, only.y + only.height - y];
  for (let top = only.y - y; top < endY; top += TILE) {
    const bottom = Math.min(endY, top + TILE);
    for (let left = only.x - x; left < endX; left += TILE) {
      const right = Math.min(endX, left + TILE);
      let even: Evened | null = null;
      for (let j = top; j < bottom; j++) {
        const spans = stretches[Math.floor(j / SQUARE)];
        const row = j * width;
        for (let k = 0; k < spans.length; k += 2) {
          const end = Math.min(right, spans[k + 1]);
          for (let i = Math.max(left, spans[k]); i < end; i++) {
            const p = row + i;
            const way = ways[p];
            if (way > most || way < -most) continue;
            even ??= evenedOut(ways, mask, sigma, { left, top, right, bottom });
            const by = moveOf(way, evenAt(even, x + i, y + j), far);
            if (!by) continue;
            toward(ways, width, height, i, j, step);
            out[p] = byte(between(mask, i + step[0] * by, j + step[1] * by));
          }
        }
      }
      if (even) yield;
    }
  }
  return out;
}

/** The mean of a mask over cells of `cell` pixels from the picture's corner, as a mask of its own. */
export function inCells(mask: MaskPart, cell: number): MaskPart {
  if (cell === 1) return mask;
  const { data, x, y, width, height, of } = mask;
  const left = Math.floor(x / cell);
  const top = Math.floor(y / cell);
  const across = Math.ceil((x + width) / cell) - left;
  const down = Math.ceil((y + height) / cell) - top;
  const out = new Uint8Array(across * down);
  const sums = new Float64Array(across);
  for (let j = 0; j < down; j++) {
    sums.fill(0);
    const from = Math.max(y, (top + j) * cell) - y;
    const end = Math.min(y + height, (top + j + 1) * cell) - y;
    for (let py = from; py < end; py++) {
      const row = py * width;
      for (let i = 0, p = row; i < across; i++) {
        const stop = Math.min(row + width, row + (left + i + 1) * cell - x);
        let sum = 0;
        for (; p < stop; p++) sum += data[p];
        sums[i] += sum;
      }
    }
    for (let i = 0; i < across; i++) {
      const wide =
        Math.min(x + width, (left + i + 1) * cell) -
        Math.max(x, (left + i) * cell);
      out[j * across + i] = Math.round(sums[i] / (wide * (end - from)));
    }
  }
  return {
    data: out,
    x: left,
    y: top,
    width: across,
    height: down,
    of: {
      width: Math.ceil(of.width / cell),
      height: Math.ceil(of.height / cell),
    },
  };
}

/** Evened by more: how each cell moves, read between them. What is finer than a cell is even by then. */
function* coarsely(
  mask: MaskPart,
  sigma: number,
  cell: number,
): Steps<Uint8Array> {
  const small = inCells(mask, cell);
  const own = sigma / cell;
  const far = farOf(own);
  const { width: across, height: down } = small;
  const squares = squaresOf(small);
  const ways = yield* waysToEdge(
    small,
    far,
    stretchesNear(squares, across, far),
  );
  const even = evenedOut(ways, small, own, {
    left: 0,
    top: 0,
    right: across,
    bottom: down,
  });
  yield;
  const moves = new Float32Array(across * down * 2);
  const step = new Float64Array(2);
  for (let j = 0, p = 0; j < down; j++) {
    for (let i = 0; i < across; i++, p++) {
      const by = moveOf(ways[p], evenAt(even, small.x + i, small.y + j), far);
      if (!by) continue;
      toward(ways, across, down, i, j, step);
      moves[p * 2] = step[0] * by * cell;
      moves[p * 2 + 1] = step[1] * by * cell;
    }
  }
  yield;
  const { width, height, x, y } = mask;
  const out = new Uint8Array(mask.data);
  let farthest = 0;
  for (const move of moves) farthest = Math.max(farthest, Math.abs(move));
  const stretches = stretchesNear(squaresOf(mask), width, farthest + 1);
  for (let j = 0; j < height; j++) {
    const fy = Math.max(0, (y + j + 0.5) / cell - 0.5 - small.y);
    const cy = Math.min(down - 1, Math.floor(fy));
    const v = fy - cy;
    const upper = cy * across;
    const lower = Math.min(down - 1, cy + 1) * across;
    const spans = stretches[Math.floor(j / SQUARE)];
    for (
      let k = 0, i = spans[0], p = j * width + i;
      k < spans.length;
      i++, p++
    ) {
      if (i === spans[k + 1]) {
        k += 2;
        i = spans[k] - 1;
        p = j * width + i;
        continue;
      }
      const fx = Math.max(0, (x + i + 0.5) / cell - 0.5 - small.x);
      const cx = Math.min(across - 1, Math.floor(fx));
      const u = fx - cx;
      const next = Math.min(across - 1, cx + 1);
      const move = (c: number) =>
        (moves[(upper + cx) * 2 + c] * (1 - u) +
          moves[(upper + next) * 2 + c] * u) *
          (1 - v) +
        (moves[(lower + cx) * 2 + c] * (1 - u) +
          moves[(lower + next) * 2 + c] * u) *
          v;
      out[p] = byte(between(mask, i + move(0), j + move(1)));
    }
    if (j % ROWS === ROWS - 1) yield;
  }
  return out;
}

/** The mask with its edge evened over `amount` pixels; `only`: the box (of the whole) it is wanted in. */
export function* evened(
  mask: MaskPart,
  amount: number,
  only: PixelBox = mask,
): Steps<Uint8Array> {
  if (!(amount > 0)) return new Uint8Array(mask.data);
  if (amount <= MOST) return yield* finely(mask, sigmaOf(amount), only);
  const first = yield* finely(mask, sigmaOf(MOST), mask);
  return yield* coarsely(
    { ...mask, data: first },
    sigmaOf(amount),
    Math.ceil(amount / MOST),
  );
}
