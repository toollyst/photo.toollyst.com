import type { PixelBox } from '../../retouch/pixels';
import { Cells } from './cells';
import { linesFor, ontoNoisyPixels } from './guided';
import { nearest } from './nearest';
import type { NoiseTable } from './noise';
import type { PixelBlocks } from './pixels';
import {
  byte,
  type MaskPart,
  SQUARE,
  type Squares,
  type Steps,
  squaresOf,
} from './plane';
import { quietReach } from './quiet';
import type { Hull } from './rows';

/*
 * The edge of a selection found again from the picture, `radius` pixels
 * each side of it: hair and fur come out as their color says, and the steps
 * of a model's cells go. A color guided filter set right on the mask
 * (`guided.ts`), by cells a third of the radius wide: finer ones fit what
 * is only grain. Toward the end of the radius it goes over into the mask as
 * it was, so there is no line where it stops, and past it nothing changes.
 */

/** How much colors (0–1, squared) have to differ in a window to tell anything. */
export const EPS = 1e-4;
/** Cells from the middle of a window to its end. */
const WINDOW = 3;
/** The share of the radius over which it goes over into what is past it. */
const FADE = 0.4;
/** A tile: about a thousand pixels, or this many cells where they are small. */
const TILE = 1024;
const TILE_CELLS = 64;
/** How finely the way to the edge is told: to the pixel for a small radius, else in shares of it. */
const TO_THE_PIXEL = 16;
const STEPS_TO_EDGE = 12;

/** Pixels a side of the cells a radius is worked out by, and how many of them a window reaches. */
export function cellsFor(radius: number, window = WINDOW) {
  const cell = Math.max(1, Math.round(radius / window));
  return { cell, reach: Math.max(1, Math.round(radius / cell)) };
}

/** Pixels past the edge's radius that are looked at too: what a part has to have round it. */
export const radiusReach = (radius: number) =>
  radius > 0 ? Math.ceil(radius * 3.5) + 8 : 0;

const [IN, OUT] = [1, 2];
const BOTH = IN | OUT;

/** Marks where in meets out: a square with both in it, and two next to each other that differ. */
function marksOf(seen: Uint8Array, width: number, height: number) {
  const marks = new Uint8Array(seen.length);
  for (let j = 0, p = 0; j < height; j++) {
    for (let i = 0; i < width; i++, p++) {
      const own = seen[p];
      if (own === BOTH) marks[p] = 1;
      if (i + 1 < width && (own | seen[p + 1]) === BOTH) {
        marks[p] = 1;
        marks[p + 1] = 1;
      }
      if (j + 1 < height && (own | seen[p + width]) === BOTH) {
        marks[p] = 1;
        marks[p + width] = 1;
      }
    }
  }
  return marks;
}

/** Where a mask goes from in to out, by squares of `side` pixels from the picture's corner. */
class EdgeGrid {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  private readonly squares: Squares;
  /** What each square has, where they are more than a pixel: they are few. */
  private readonly seen: Uint8Array | null = null;

  constructor(
    private readonly mask: MaskPart,
    readonly side: number,
    squares = squaresOf(mask),
  ) {
    const { x, y, width, height } = mask;
    this.x = Math.floor(x / side);
    this.y = Math.floor(y / side);
    this.width = Math.ceil((x + width) / side) - this.x;
    this.height = Math.ceil((y + height) / side) - this.y;
    this.squares = squares;
    if (side > 1) this.seen = this.look();
  }

  /** Whether it is this one: the same bytes at the same place. */
  is({ x, y, width, height }: MaskPart, side: number): boolean {
    const { mask } = this;
    return (
      side === this.side &&
      x === mask.x &&
      y === mask.y &&
      width === mask.width &&
      height === mask.height
    );
  }

  /** The squares of the same bytes, laid with another side. */
  squaresOf({ width }: MaskPart): Squares | undefined {
    return width === this.mask.width ? this.squares : undefined;
  }

  private look(): Uint8Array {
    const { mask, side, squares } = this;
    const { data, x, y, width, height } = mask;
    const seen = new Uint8Array(this.width * this.height);
    for (let sy = 0, k = 0; sy < squares.down; sy++) {
      const bottom = Math.min(height, (sy + 1) * SQUARE);
      for (let sx = 0; sx < squares.across; sx++, k++) {
        const left = sx * SQUARE;
        const right = Math.min(width, left + SQUARE);
        const mixed = squares.least[k] < 128 && squares.most[k] >= 128;
        const all = squares.most[k] >= 128 ? IN : OUT;
        const first = Math.floor((x + left) / side) - this.x;
        const last = Math.floor((x + right - 1) / side) - this.x;
        if (!mixed) {
          const under = Math.floor((y + bottom - 1) / side) - this.y;
          let j = Math.floor((y + sy * SQUARE) / side) - this.y;
          for (; j <= under; j++) {
            const row = j * this.width;
            for (let i = first; i <= last; i++) seen[row + i] |= all;
          }
          continue;
        }
        for (let j = sy * SQUARE; j < bottom; j++) {
          const row = (Math.floor((y + j) / side) - this.y) * this.width;
          for (let i = left, c = first; i < right; c++) {
            const end = Math.min(right, (this.x + c + 1) * side - x);
            let both = 0;
            for (; i < end; i++) both |= data[j * width + i] >= 128 ? IN : OUT;
            seen[row + c] |= both;
          }
        }
      }
    }
    return seen;
  }

  /** The marks in a box of squares (on the grid), or null when there are none. */
  marks(left: number, top: number, width: number, height: number) {
    const { mask, side, squares } = this;
    // Whether any of it is not all in or all out, by the mask's own squares.
    const across = (at: number) =>
      Math.min(squares.across - 1, Math.max(0, Math.floor(at / SQUARE)));
    const down = (at: number) =>
      Math.min(squares.down - 1, Math.max(0, Math.floor(at / SQUARE)));
    let [least, most] = [255, 0];
    const last = across((left + width) * side - mask.x);
    const bottom = down((top + height) * side - mask.y);
    for (let j = down(top * side - mask.y); j <= bottom; j++) {
      for (let i = across(left * side - mask.x); i <= last; i++) {
        const k = j * squares.across + i;
        least = Math.min(least, squares.least[k]);
        most = Math.max(most, squares.most[k]);
      }
    }
    if (least >= 128 || most < 128) return null;
    const part = new Uint8Array(width * height);
    for (let j = 0, p = 0; j < height; j++) {
      const row = (top + j - this.y) * this.width + left - this.x;
      if (this.seen) {
        part.set(this.seen.subarray(row, row + width), p);
        p += width;
        continue;
      }
      for (let i = 0; i < width; i++, p++) {
        part[p] = mask.data[row + i] >= 128 ? IN : OUT;
      }
    }
    const marks = marksOf(part, width, height);
    return marks.includes(1) ? marks : null;
  }
}

/** The grid last laid over each mask: a radius dragged goes over the same again and again. */
const laid = new WeakMap<object, EdgeGrid>();

function gridOver(mask: MaskPart, side: number): EdgeGrid {
  const known = laid.get(mask.data);
  if (known?.is(mask, side)) return known;
  const grid = new EdgeGrid(mask, side, known?.squaresOf(mask));
  laid.set(mask.data, grid);
  return grid;
}

/**
 * How much of what is found counts at each pixel of a box: 255 along the
 * edge, down to 0 at the radius; `hull`, from where to where of each row
 * any does. False when nothing does, and then nothing is written.
 */
function countsIn(
  grid: EdgeGrid,
  radius: number,
  box: { x: number; y: number; width: number; height: number },
  out: Uint8Array,
  hull: Hull,
): boolean {
  const { side } = grid;
  const far = Math.ceil(radius / side) + 2;
  const left = Math.max(grid.x, Math.floor(box.x / side) - far);
  const top = Math.max(grid.y, Math.floor(box.y / side) - far);
  const right = Math.min(
    grid.x + grid.width,
    Math.ceil((box.x + box.width) / side) + far,
  );
  const bottom = Math.min(
    grid.y + grid.height,
    Math.ceil((box.y + box.height) / side) + far,
  );
  const [width, height] = [right - left, bottom - top];
  const marks = grid.marks(left, top, width, height);
  if (!marks) return false;
  const past = (far + 1) * (far + 1);
  const squared = nearest(marks, width, height, far, past);
  const inner = radius * (1 - FADE);
  const countAt = (away: number) => {
    if (away >= radius) return 0;
    if (away <= inner) return 255;
    // Slow at both ends, so neither shows as a line.
    const share = (radius - away) / (radius * FADE);
    return byte(255 * share * share * (3 - 2 * share));
  };
  let some = false;
  if (side === 1) {
    const counts = new Uint8Array(past + 1);
    for (let at = 0; at < past; at++) counts[at] = countAt(Math.sqrt(at));
    for (let j = 0, p = 0; j < box.height; j++) {
      const row = (box.y + j - top) * width + box.x - left;
      let [first, end] = [0, 0];
      for (let i = 0; i < box.width; i++, p++) {
        const count = counts[squared[row + i]];
        out[p] = count;
        if (!count) continue;
        if (!end) first = i;
        end = i + 1;
      }
      hull.begin[j] = first;
      hull.end[j] = end;
      if (end) some = true;
    }
    return some;
  }
  const wayOf = Float32Array.from(
    { length: past + 1 },
    (_, each) => Math.sqrt(each) * side,
  );
  // From where to where of each row of squares any is within the radius.
  const begins = new Int32Array(height).fill(width);
  const ends = new Int32Array(height);
  for (let j = 0, p = 0; j < height; j++) {
    for (let i = 0; i < width; i++, p++) {
      if (wayOf[squared[p]] >= radius) continue;
      if (begins[j] > i) begins[j] = i;
      ends[j] = i + 1;
    }
  }
  // Between the middles of the squares, a row of pixels at a time.
  const near = new Int32Array(box.width);
  const next = new Int32Array(box.width);
  const shares = new Float32Array(box.width);
  /** The first pixel each square's way counts at, and the first past them. */
  const firsts = new Int32Array(width + 1).fill(box.width);
  const lasts = new Int32Array(width + 1).fill(box.width);
  for (let i = box.width - 1; i >= 0; i--) {
    const at = (box.x + i + 0.5) / side - 0.5 - left;
    const k = Math.floor(at);
    near[i] = Math.min(width - 1, Math.max(0, k));
    next[i] = Math.min(width - 1, Math.max(0, k + 1));
    shares[i] = at - k;
    firsts[next[i]] = i;
    lasts[near[i]] = i;
  }
  for (let k = width - 1; k >= 0; k--) {
    firsts[k] = Math.min(firsts[k], firsts[k + 1]);
    lasts[k] = Math.min(lasts[k], lasts[k + 1]);
  }
  const line = new Float32Array(width);
  for (let j = 0; j < box.height; j++) {
    const row = j * box.width;
    const at = (box.y + j + 0.5) / side - 0.5 - top;
    const k = Math.floor(at);
    const over = Math.min(height - 1, Math.max(0, k));
    const under = Math.min(height - 1, Math.max(0, k + 1));
    const begin = Math.min(begins[over], begins[under]);
    const end = Math.max(ends[over], ends[under]);
    hull.begin[j] = 0;
    hull.end[j] = 0;
    if (begin >= end) continue;
    const v = at - k;
    const last = Math.min(width - 1, end);
    for (let i = Math.max(0, begin - 1); i <= last; i++) {
      const way = wayOf[squared[over * width + i]];
      line[i] = way + (wayOf[squared[under * width + i]] - way) * v;
    }
    const from = firsts[begin];
    const to = Math.max(from, lasts[end]);
    hull.begin[j] = from;
    hull.end[j] = to;
    // Between two middles both past it, or both well within, all of it is.
    for (let i = from; i < to; ) {
      const [a, b] = [line[near[i]], line[next[i]]];
      let stop = i + 1;
      while (stop < to && near[stop] === near[i] && next[stop] === next[i]) {
        stop++;
      }
      if (a >= radius && b >= radius) out.fill(0, row + i, row + stop);
      else if (a <= inner && b <= inner) out.fill(255, row + i, row + stop);
      else {
        for (let p = i; p < stop; p++) {
          const way = a + (b - a) * shares[p];
          out[row + p] = way >= radius ? 0 : way <= inner ? 255 : countAt(way);
        }
      }
      some ||= a < radius || b < radius;
      i = stop;
    }
  }
  return some;
}

/** Reads a mask at hand; past its own edge, its edge again. */
export const readMask =
  (mask: MaskPart) =>
  (x: number, y: number, width: number, height: number, out: Uint8Array) => {
    const { data } = mask;
    for (let j = 0; j < height; j++) {
      const row =
        Math.min(mask.height - 1, Math.max(0, y + j - mask.y)) * mask.width;
      const to = j * width;
      const from = Math.min(width, Math.max(0, mask.x - x));
      const end = Math.max(from, Math.min(width, mask.x + mask.width - x));
      if (from) out.fill(data[row], to, to + from);
      if (end > from) {
        out.set(
          data.subarray(row + x + from - mask.x, row + x + end - mask.x),
          to + from,
        );
      }
      if (end < width) {
        out.fill(data[row + mask.width - 1], to + end, to + width);
      }
    }
  };

/**
 * The mask with its edge found again, `radius` pixels each side; a tile at a
 * time. `noise`: the picture's, not to be taken for any of the thing.
 * `only`: the box (of the whole) it is wanted in.
 */
export function* foundAgain(
  mask: MaskPart,
  pixels: PixelBlocks,
  radius: number,
  noise: NoiseTable | null = null,
  only: PixelBox = mask,
): Steps<Uint8Array> {
  const out = new Uint8Array(mask.data);
  if (!(radius > 0)) return out;
  const { cell, reach } = cellsFor(radius);
  const cells = new Cells(pixels, readMask(mask), cell);
  const grid = gridOver(
    mask,
    radius <= TO_THE_PIXEL ? 1 : Math.round(radius / STEPS_TO_EDGE),
  );
  yield;
  const room = noise ? quietReach(cell) : 0;
  const side =
    cell * TILE_CELLS <= TILE
      ? cell * TILE_CELLS
      : Math.ceil(TILE / cell) * cell;
  const right = only.x + only.width;
  const bottom = only.y + only.height;
  const counts = new Uint8Array(side * side);
  const found = new Uint8Array(side * side);
  const hull = { begin: new Int32Array(side), end: new Int32Array(side) };
  for (let y = Math.floor(only.y / side) * side; y < bottom; y += side) {
    cells.forgetOver(Math.floor((y - room) / cell) - 2 * reach - 2);
    for (let x = Math.floor(only.x / side) * side; x < right; x += side) {
      const left = Math.max(x, only.x);
      const top = Math.max(y, only.y);
      const box = {
        x: left,
        y: top,
        width: Math.min(right, x + side) - left,
        height: Math.min(bottom, y + side) - top,
      };
      if (!countsIn(grid, radius, box, counts, hull)) continue;
      const lines = linesFor(cells, box, reach, EPS, room);
      ontoNoisyPixels(lines, cells, pixels, noise, box, counts, found, hull);
      for (let j = 0; j < box.height; j++) {
        const last = j * box.width + hull.end[j];
        let p = j * box.width + hull.begin[j];
        let at =
          (box.y + j - mask.y) * mask.width + box.x - mask.x + hull.begin[j];
        for (; p < last; p++, at++) {
          if (!counts[p]) continue;
          const was = out[at];
          out[at] = byte(was + ((found[p] - was) * counts[p]) / 255);
        }
      }
      yield;
    }
  }
  return out;
}
