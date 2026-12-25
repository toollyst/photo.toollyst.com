import type { MaskPart } from './plane';

/*
 * Pieces on their own and holes, smaller than a square of so many pixels a
 * side, cleared and filled. The pieces of a whole mask are found once, by
 * its rows' runs; for a size, only the small ones are written over, with
 * the soft skirt round them down to where another begins.
 */

/** Runs of a mask in or out along its rows, and which piece each is of. */
type Runs = {
  /** Where each begins. */
  from: Int32Array;
  /** How many pixels the piece has a run is of, by run. */
  sizes: Int32Array;
  /** Whether it is in. */
  held: Uint8Array;
};

function runsOf({ data, width, height }: MaskPart): Runs {
  let many = 0;
  const rows = new Int32Array(height + 1);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let last = -1;
    for (let p = row; p < row + width; p++) {
      const own = data[p] >> 7;
      if (own !== last) many++;
      last = own;
    }
    rows[y + 1] = many;
  }
  const from = new Int32Array(many + 1);
  const held = new Uint8Array(many);
  for (let y = 0, k = 0; y < height; y++) {
    const row = y * width;
    let last = -1;
    for (let p = row; p < row + width; p++) {
      const own = data[p] >> 7;
      if (own !== last) {
        from[k] = p;
        held[k++] = own;
      }
      last = own;
    }
  }
  from[many] = width * height;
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
  const endOf = (k: number) => from[k + 1];
  for (let y = 1; y < height; y++) {
    let a = rows[y - 1];
    for (let b = rows[y]; b < rows[y + 1]; b++) {
      const corner = held[b];
      const begin = from[b] - width - corner;
      const end = endOf(b) - width + corner;
      while (a > rows[y - 1] && endOf(a - 1) > begin) a--;
      for (; a < rows[y] && from[a] < end; a++) {
        if (endOf(a) <= begin || held[a] !== held[b]) continue;
        const [p, q] = [root(a), root(b)];
        if (p !== q) parent[Math.max(p, q)] = Math.min(p, q);
      }
    }
  }
  const sizes = new Int32Array(many);
  for (let k = 0; k < many; k++) sizes[root(k)] += endOf(k) - from[k];
  for (let k = 0; k < many; k++) sizes[k] = sizes[root(k)];
  return { from, sizes, held };
}

/** A whole mask's pieces and holes, found the first time a size is asked for. */
export class Specks {
  private runs: Runs | null = null;

  constructor(private readonly mask: MaskPart) {}

  /** Bytes it takes besides the mask. */
  get bytes(): number {
    const { runs } = this;
    return runs ? runs.from.length * 9 : 0;
  }

  /** The mask without those smaller than a square of `side` pixels. */
  without(side: number): Uint8Array<ArrayBuffer> {
    const { data, width, height } = this.mask;
    const out = new Uint8Array(data);
    const least = side * side;
    if (!(least > 1)) return out;
    this.runs ??= runsOf(this.mask);
    const { from, sizes, held } = this.runs;
    // A soft skirt goes with its piece: as long as it falls (or a hole's
    // rises) away from it, and no farther than the piece may be wide.
    let edge: number[] = [];
    for (let k = 0; k < sizes.length; k++) {
      if (sizes[k] >= least) continue;
      for (let p = from[k]; p < from[k + 1]; p++) {
        out[p] = held[k] ? 0 : 255;
        edge.push(p);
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
