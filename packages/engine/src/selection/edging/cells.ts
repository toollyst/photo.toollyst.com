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
    // A square of the picture after another, its pixels four bytes at once.
    const right = left + width;
    const bottom = top + height;
    for (let v = Math.floor(top / READ); v * READ < bottom; v++) {
      for (let u = Math.floor(left / READ); u * READ < right; u++) {
        const square = pixels.at(u, v);
        const words = new Uint32Array(
          square.buffer,
          square.byteOffset,
          square.byteLength / 4,
        );
        const wide = pixels.wide(u);
        const from = Math.max(left, u * READ);
        const end = Math.min(right, (u + 1) * READ);
        const last = Math.min(bottom, (v + 1) * READ);
        for (let y = Math.max(top, v * READ); y < last; y++) {
          const to = Math.floor((y - top) / cell) * SIDE * PER_CELL;
          const own = (y - v * READ) * wide - u * READ;
          const held = (y - top) * width - left;
          for (let x = from; x < end; ) {
            const k = Math.floor((x - left) / cell);
            // Red and blue are added up side by side: so many, and neither
            // reaches the other.
            const stop = Math.min(end, left + (k + 1) * cell, x + 256);
            let [both, green, much] = [0, 0, 0];
            for (; x < stop; x++) {
              const word = words[own + x];
              both += word & 0xff00ff;
              green += (word >>> 8) & 0xff;
              much += bytes[held + x];
            }
            const o = to + k * PER_CELL;
            sums[o] += both & 0xffff;
            sums[o + 1] += green;
            sums[o + 2] += both >>> 16;
            sums[o + 3] += much;
          }
        }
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
