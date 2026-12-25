import type { Size } from '../core/types';

/**
 * A number for each pixel of a picture averaged down to a smaller copy of
 * it, some rows of the picture at a time. Pure.
 */
export class Shrunk {
  private readonly sums: Float32Array;
  private readonly counts: Uint32Array;
  /** Which column of the copy each of the picture's falls in. */
  private readonly columns: Uint32Array;

  constructor(
    private readonly whole: Size,
    readonly to: Size,
  ) {
    this.sums = new Float32Array(to.width * to.height);
    this.counts = new Uint32Array(to.width * to.height);
    this.columns = Uint32Array.from({ length: whole.width }, (_, x) =>
      Math.min(to.width - 1, Math.floor((x * to.width) / whole.width)),
    );
  }

  /** Adds `values`' rows `from` to `end` (as wide as the picture, the first of them its row `top`). */
  add(values: Float32Array, top: number, from: number, end: number) {
    const { whole, to, sums, counts, columns } = this;
    for (let row = from; row < end; row++) {
      const y = Math.min(
        to.height - 1,
        Math.floor(((top + row) * to.height) / whole.height),
      );
      const start = y * to.width;
      const at = row * whole.width;
      for (let x = 0; x < whole.width; x++) {
        const cell = start + columns[x];
        sums[cell] += values[at + x];
        counts[cell]++;
      }
    }
  }

  /** The averages, once every row was added. */
  done(): Float32Array {
    return this.sums.map((sum, cell) => sum / Math.max(1, this.counts[cell]));
  }
}

/** A field made for one size read at another a pixel off it (each rounds its own way). */
export function fitted(field: Float32Array, of: Size, to: Size): Float32Array {
  if (of.width === to.width && of.height === to.height) return field;
  const out = new Float32Array(to.width * to.height);
  for (let y = 0; y < to.height; y++) {
    const from = Math.floor((y * of.height) / to.height) * of.width;
    for (let x = 0; x < to.width; x++) {
      out[y * to.width + x] =
        field[from + Math.floor((x * of.width) / to.width)];
    }
  }
  return out;
}
