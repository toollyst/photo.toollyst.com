import type { Size } from '../../core/types';
import type { PixelBox } from '../../retouch/pixels';

/*
 * What the edge of a selection is worked on: its mask, a byte a pixel, whole
 * or the part of it that is at hand, and where that part lies in its whole
 * picture. Everything that looks at a grid of the picture lays it from the
 * picture's own corner, so a part worked out alone (what the screen shows,
 * a tile) says the same as the whole, a little in from where it was cut.
 *
 * What takes long comes as steps, with room between them for whoever waits
 * on the same worker: `finish` takes them one after another, the render
 * worker takes a breath between.
 */

/** A mask, a byte a pixel (0 none of it, 255 all of it), or a part of one. */
export type MaskPart = {
  data: Uint8Array | Uint8ClampedArray;
  /** Where it lies in the whole, in pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** The whole picture's size. */
  of: Size;
};

/** A picture's straight RGBA in a box of it, all on the picture. */
export type ReadPixels = (box: PixelBox) => Uint8Array | Uint8ClampedArray;

/** Work done a piece at a time: it may rest, or be left, between two. */
export type Steps<Result> = Generator<undefined, Result, undefined>;

/** Takes all the steps at once. */
export function finish<Result>(steps: Steps<Result>): Result {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

/** Squares the mask is looked over by, for where anything is to do. */
export const SQUARE = 32;

/** The least and the most of a mask in each of its squares (`SQUARE`), row by row from its own corner. */
export type Squares = {
  across: number;
  down: number;
  least: Uint8Array;
  most: Uint8Array;
};

export function squaresOf({ data, width, height }: MaskPart): Squares {
  const across = Math.ceil(width / SQUARE);
  const down = Math.ceil(height / SQUARE);
  const least = new Uint8Array(across * down).fill(255);
  const most = new Uint8Array(across * down);
  for (let y = 0; y < height; y++) {
    const at = Math.floor(y / SQUARE) * across;
    const row = y * width;
    for (let i = 0; i < across; i++) {
      let [low, high] = [least[at + i], most[at + i]];
      const end = row + Math.min(width, (i + 1) * SQUARE);
      for (let p = row + i * SQUARE; p < end; p++) {
        const value = data[p];
        if (value < low) low = value;
        if (value > high) high = value;
      }
      least[at + i] = low;
      most[at + i] = high;
    }
  }
  return { across, down, least, most };
}

/** The squares with whatever is within `reach` pixels of them taken in too. */
export function reaching(
  { across, down, least, most }: Squares,
  reach: number,
): Squares {
  const by = Math.ceil(reach / SQUARE);
  const wide = { least: least.slice(), most: most.slice() };
  // Across, then down: the box round each square.
  const [low, high] = [new Uint8Array(across), new Uint8Array(across)];
  for (let y = 0; y < down; y++) {
    const at = y * across;
    for (let x = 0; x < across; x++) {
      let [l, h] = [255, 0];
      const end = Math.min(across - 1, x + by);
      for (let i = Math.max(0, x - by); i <= end; i++) {
        l = Math.min(l, least[at + i]);
        h = Math.max(h, most[at + i]);
      }
      low[x] = l;
      high[x] = h;
    }
    wide.least.set(low, at);
    wide.most.set(high, at);
  }
  const out = { across, down, least: wide.least, most: wide.most };
  const [columns, tops] = [wide.least.slice(), wide.most.slice()];
  for (let y = 0; y < down; y++) {
    const end = Math.min(down - 1, y + by);
    for (let x = 0; x < across; x++) {
      let [l, h] = [255, 0];
      for (let j = Math.max(0, y - by); j <= end; j++) {
        l = Math.min(l, columns[j * across + x]);
        h = Math.max(h, tops[j * across + x]);
      }
      out.least[y * across + x] = l;
      out.most[y * across + x] = h;
    }
  }
  return out;
}

/**
 * Where a mask may change when what is within `reach` pixels of a pixel
 * counts: by each row of its squares, where along the row such stretches
 * begin and end, one after another. Anywhere else all of that is the same.
 */
export type Stretches = Int32Array[];

export function stretchesNear(
  squares: Squares,
  width: number,
  reach: number,
): Stretches {
  const { across, down, least, most } = reaching(squares, reach);
  return Array.from({ length: down }, (_, row) => {
    const found: number[] = [];
    for (let i = 0; i < across; i++) {
      const at = row * across + i;
      if (least[at] === most[at]) continue;
      const begin = i * SQUARE;
      const end = Math.min(width, begin + SQUARE);
      if (found[found.length - 1] === begin) found[found.length - 1] = end;
      else found.push(begin, end);
    }
    return Int32Array.from(found);
  });
}

/** A byte of a value 0–255, rounded. */
export const byte = (value: number) =>
  value <= 0 ? 0 : value >= 255 ? 255 : (value + 0.5) | 0;
