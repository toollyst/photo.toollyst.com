import type { Size } from '../../core/types';
import { type PixelBlocks, READ } from './pixels';

/*
 * A picture and a mask of it by cells: the mean color of each cell and how
 * much of it is in. Cells lie from the picture's corner, and a mean is a
 * whole number (`FULL` for 255), so sums over them come out the same in
 * whatever order and from whichever tile they are added.
 */

/** What a cell all white, or all in, counts. */
export const FULL = 65_280;
/** Cells a side worked out at once. */
export const SIDE = 16;
/** What is kept of a cell: red, green, blue, how much is in. */
export const PER_CELL = 4;

/** A mask's bytes in a box, a row after another, into `out`. */
export type ReadMask = (
  x: number,
  y: number,
  width: number,
  height: number,
  out: Uint8Array,
) => void;

export class Cells {
  /** How many there are. */
  readonly across: number;
  readonly down: number;
  private readonly blocks = new Map<number, Uint16Array>();
  private readonly wide: number;
  private readonly bytes: Uint8Array;

  constructor(
    private readonly pixels: PixelBlocks,
    private readonly mask: ReadMask,
    /** Pixels a side. */
    readonly cell: number,
    readonly size: Size = pixels.size,
  ) {
    this.across = Math.ceil(size.width / cell);
    this.down = Math.ceil(size.height / cell);
    this.wide = Math.ceil(this.across / SIDE);
    this.bytes = new Uint8Array(
      Math.min(SIDE * cell, size.width) * Math.min(SIDE * cell, size.height),
    );
  }

  /** The cells of block `column`, `row`: `SIDE` × `SIDE`, `PER_CELL` numbers each. */
  block(column: number, row: number): Uint16Array {
    const key = row * this.wide + column;
    let made = this.blocks.get(key);
    if (!made) {
      made = this.work(column, row);
      this.blocks.set(key, made);
    }
    return made;
  }

  /** Lets go of the blocks wholly over cell row `row`. */
  forgetOver(row: number) {
    const least = Math.floor(row / SIDE) * this.wide;
    for (const key of this.blocks.keys()) {
      if (key < least) this.blocks.delete(key);
    }
  }

  private work(column: number, row: number): Uint16Array {
    const { cell, size, pixels, bytes } = this;
    const left = column * SIDE * cell;
    const top = row * SIDE * cell;
    const width = Math.min(size.width - left, SIDE * cell);
    const height = Math.min(size.height - top, SIDE * cell);
    this.mask(left, top, width, height, bytes);
    const across = Math.ceil(width / cell);
    const sums = new Float64Array(SIDE * SIDE * PER_CELL);
    for (let y = 0; y < height; y++) {
      const line = top + y;
      const blockRow = Math.floor(line / READ);
      const inBlock = line - blockRow * READ;
      const to = Math.floor(y / cell) * SIDE * PER_CELL;
      let from = -1;
      let block = pixels.at(0, blockRow);
      let base = 0;
      for (let k = 0; k < across; k++) {
        let [red, green, blue, held] = [0, 0, 0, 0];
        const end = Math.min(width, (k + 1) * cell);
        for (let x = k * cell; x < end; ) {
          const at = left + x;
          const which = Math.floor(at / READ);
          if (which !== from) {
            from = which;
            block = pixels.at(which, blockRow);
            base = inBlock * pixels.wide(which) - which * READ;
          }
          const stop = Math.min(end, (which + 1) * READ - left);
          for (let i = (base + at) * 4; x < stop; x++, i += 4) {
            red += block[i];
            green += block[i + 1];
            blue += block[i + 2];
            held += bytes[y * width + x];
          }
        }
        const o = to + k * PER_CELL;
        sums[o] += red;
        sums[o + 1] += green;
        sums[o + 2] += blue;
        sums[o + 3] += held;
      }
    }
    const out = new Uint16Array(SIDE * SIDE * PER_CELL);
    for (let j = 0; j * cell < height; j++) {
      const high = Math.min(height, (j + 1) * cell) - j * cell;
      for (let k = 0; k < across; k++) {
        const many = high * (Math.min(width, (k + 1) * cell) - k * cell);
        const o = (j * SIDE + k) * PER_CELL;
        for (let c = 0; c < PER_CELL; c++) {
          out[o + c] = Math.round((sums[o + c] * 256) / many);
        }
      }
    }
    return out;
  }
}
