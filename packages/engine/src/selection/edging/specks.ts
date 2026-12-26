import type { MaskPart } from './plane';

/*
 * Pieces on their own and holes, smaller than a square of so many pixels a
 * side, cleared and filled. On its own is one with nothing of the mask
 * between it and the next. The pieces of a whole mask are found once, by
 * its rows' runs; for a size, only the small ones are written over, with
 * the soft skirt round them down to where another begins.
 */

/** Runs of a mask along its rows that are in, or out, and which piece each is of. */
type Runs = {
  /** Where each begins, and where it ends. */
  from: Int32Array;
  to: Int32Array;
  /** How many pixels its piece has that are in (or out) by half or more, by run. */
  sizes: Int32Array;
};

/**
 * As much as this between two pieces and they are one: what a coarse mask
 * has cell by cell, or corner to corner, never falls that low between.
 */
const BETWEEN = 64;

/** Pieces, or with `holes` holes. */
function runsOf({ data, width, height }: MaskPart, holes: boolean): Runs {
  const inside = (p: number) =>
    holes ? data[p] <= 255 - BETWEEN : data[p] >= BETWEEN;
  const rows = new Int32Array(height + 1);
  const each = (told: (from: number, to: number) => void) => {
    for (let y = 0, many = 0; y < height; y++) {
      const end = (y + 1) * width;
      for (let p = y * width; p < end; p++) {
        if (!inside(p)) continue;
        const from = p;
        while (p < end && inside(p)) p++;
        told(from, p);
        many++;
      }
      rows[y + 1] = many;
    }
  };
  let many = 0;
  each(() => many++);
  const from = new Int32Array(many);
  const to = new Int32Array(many);
  let k = 0;
  each((first, end) => {
    from[k] = first;
    to[k++] = end;
  });
  // Runs that touch are one piece: those in at their corners too.
  const parent = Int32Array.from({ length: many }, (_, i) => i);
  const root = (of: number) => {
    let at = of;
    while (parent[at] !== at) {
      parent[at] = parent[parent[at]];
      at = parent[at];
    }
    return at;
  };
  const corner = holes ? 0 : 1;
  for (let y = 1; y < height; y++) {
    let a = rows[y - 1];
    for (let b = rows[y]; b < rows[y + 1]; b++) {
      const begin = from[b] - width - corner;
      const end = to[b] - width + corner;
      while (a > rows[y - 1] && to[a - 1] > begin) a--;
      for (; a < rows[y] && from[a] < end; a++) {
        if (to[a] <= begin) continue;
        const [p, q] = [root(a), root(b)];
        if (p !== q) parent[Math.max(p, q)] = Math.min(p, q);
      }
    }
  }
  const sizes = new Int32Array(many);
  for (let i = 0; i < many; i++) {
    let own = 0;
    for (let p = from[i]; p < to[i]; p++) {
      if (data[p] >> 7 === (holes ? 0 : 1)) own++;
    }
    sizes[root(i)] += own;
  }
  for (let i = 0; i < many; i++) sizes[i] = sizes[root(i)];
  return { from, to, sizes };
}

/**
 * The mask with its pieces in whole: all that is in by a quarter where some
 * of it is in by half, as its line shows it. What is only soft, a model's
 * doubt far from what it found, isn't there. One in nowhere by half is as
 * it was.
 */
export function inWhole(mask: MaskPart): Uint8Array<ArrayBuffer> {
  const { from, to, sizes } = runsOf(mask, false);
  if (!sizes.some((size) => size > 0)) return new Uint8Array(mask.data);
  const out = new Uint8Array(mask.data.length);
  for (let k = 0; k < sizes.length; k++) {
    if (sizes[k]) out.fill(255, from[k], to[k]);
  }
  return out;
}

/** A whole mask's pieces and holes, found the first time a size is asked for. */
export class Specks {
  private runs: { pieces: Runs; holes: Runs } | null = null;

  constructor(private readonly mask: MaskPart) {}

  /** Bytes it takes besides the mask. */
  get bytes(): number {
    const { pieces, holes } = this.runs ?? {};
    return ((pieces?.from.length ?? 0) + (holes?.from.length ?? 0)) * 12;
  }

  /** The mask without those smaller than a square of `side` pixels. */
  without(side: number): Uint8Array<ArrayBuffer> {
    const { data, width, height } = this.mask;
    const out = new Uint8Array(data);
    const least = side * side;
    if (!(least > 1)) return out;
    this.runs ??= {
      pieces: runsOf(this.mask, false),
      holes: runsOf(this.mask, true),
    };
    // A soft skirt goes with its piece: as long as it falls (or a hole's
    // rises) away from it, and no farther than the piece may be wide.
    let edge: number[] = [];
    for (const [{ from, to, sizes }, over] of [
      [this.runs.pieces, 0],
      [this.runs.holes, 255],
    ] as const) {
      for (let k = 0; k < sizes.length; k++) {
        // One that is in nowhere by half is no piece, only soft.
        if (!sizes[k] || sizes[k] >= least) continue;
        for (let p = from[k]; p < to[k]; p++) {
          out[p] = over;
          edge.push(p);
        }
      }
    }
    for (let away = 0; away < side && edge.length; away++) {
      const next: number[] = [];
      for (const p of edge) {
        const x = p % width;
        const filled = out[p] === 255;
        for (let j = p >= width ? -1 : 0; j <= 1; j++) {
          if (Math.floor(p / width) + j >= height) break;
          for (let i = x ? -1 : 0; i <= (x + 1 < width ? 1 : 0); i++) {
            const q = p + j * width + i;
            const value = data[q];
            // Written over already, or nothing of a skirt.
            if (out[q] !== value || value === 0 || value === 255) continue;
            if (
              filled
                ? value < 128 || value < data[p]
                : value >= 128 || value > data[p]
            )
              continue;
            out[q] = filled ? 255 : 0;
            next.push(q);
          }
        }
      }
      edge = next;
    }
    return out;
  }
}
