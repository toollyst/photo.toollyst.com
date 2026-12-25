import { type MaskPart, SQUARE, type Steps, type Stretches } from './plane';

/*
 * How far each cell of a grid is from the nearest one marked, exactly, up to
 * a reach: whole numbers squared, so a part of the grid says the same as all
 * of it. Down the columns first, then along the rows by the lower envelope
 * of parabolas (Felzenszwalb and Huttenlocher).
 */

/** Room for one row of the envelope, kept from row to row. */
export class RowRoom {
  readonly sites: Int32Array;
  readonly from: Float64Array;
  constructor(readonly width: number) {
    this.sites = new Int32Array(width);
    this.from = new Float64Array(width + 1);
  }
}

/**
 * One row: `down[i]` is how far straight up or down the nearest mark in
 * column i is (more than `far`: none is). Writes the squared distance to
 * the nearest mark of all to `out`, `none` where it is farther than `far`.
 */
export function alongRow(
  down: ArrayLike<number>,
  start: number,
  width: number,
  far: number,
  out: Int32Array,
  none: number,
  { sites, from }: RowRoom,
  /** Told the column the nearest mark is in, from the row's start. */
  which?: Int32Array,
): void {
  let last = -1;
  for (let x = 0; x < width; x++) {
    const own = down[start + x];
    if (own > far) continue;
    const mine = own * own + x * x;
    let begins = Number.NEGATIVE_INFINITY;
    while (last >= 0) {
      const site = sites[last];
      const other = down[start + site];
      begins = (mine - other * other - site * site) / (2 * (x - site));
      if (begins > from[last]) break;
      last--;
      begins = Number.NEGATIVE_INFINITY;
    }
    last++;
    sites[last] = x;
    from[last] = begins;
  }
  if (last < 0) {
    out.fill(none, 0, width);
    return;
  }
  const most = far * far;
  from[last + 1] = Number.POSITIVE_INFINITY;
  for (let x = 0, k = 0; x < width; x++) {
    while (from[k + 1] < x) k++;
    const by = x - sites[k];
    const own = down[start + sites[k]];
    const squared = by * by + own * own;
    out[x] = squared > most ? none : squared;
    if (which) which[x] = sites[k];
  }
}

/** Rows between two rests. */
const ROWS = 512;

/**
 * How far straight up or down each pixel of a mask is from the nearest one
 * in by `level` or more (`in`), or by less (`out`): into `down`, `far` + 1
 * where none is within `far`. Only along `stretches`: elsewhere there is
 * nothing to tell.
 */
export function* upAndDown(
  { data, width, height }: MaskPart,
  of: 'in' | 'out',
  level: number,
  far: number,
  stretches: Stretches,
  down: Uint16Array,
): Steps<void> {
  const beyond = far + 1;
  down.fill(beyond);
  // Told by one comparison either way.
  const [low, high] = of === 'in' ? [level, 255] : [0, level - 1];
  for (let y = 0; y < height; y++) {
    const spans = stretches[Math.floor(y / SQUARE)];
    const row = y * width;
    for (let k = 0; k < spans.length; k += 2) {
      for (let p = row + spans[k]; p < row + spans[k + 1]; p++) {
        const value = data[p];
        if (value >= low && value <= high) down[p] = 0;
        else if (y) {
          const over = down[p - width] + 1;
          if (over < beyond) down[p] = over;
        }
      }
    }
    if (y % ROWS === ROWS - 1) yield;
  }
  for (let y = height - 2; y >= 0; y--) {
    const spans = stretches[Math.floor(y / SQUARE)];
    const row = y * width;
    for (let k = 0; k < spans.length; k += 2) {
      for (let p = row + spans[k]; p < row + spans[k + 1]; p++) {
        const under = down[p + width] + 1;
        if (under < down[p]) down[p] = under;
      }
    }
    if (y % ROWS === 0) yield;
  }
}

/** The squared distance of each cell to the nearest one marked (not 0); `none` where none is within `far`. */
export function nearest(
  marks: Uint8Array,
  width: number,
  height: number,
  far: number,
  none: number,
): Int32Array {
  const beyond = Math.min(65535, far + 1);
  const down = new Uint16Array(width * height);
  for (let p = 0; p < width; p++) down[p] = marks[p] ? 0 : beyond;
  for (let p = width; p < down.length; p++) {
    const over = down[p - width];
    down[p] = marks[p] ? 0 : over < beyond ? over + 1 : beyond;
  }
  for (let p = down.length - width - 1; p >= 0; p--) {
    const under = down[p + width] + 1;
    if (under < down[p]) down[p] = under;
  }
  const out = new Int32Array(width * height);
  const row = new Int32Array(width);
  const room = new RowRoom(width);
  for (let y = 0; y < height; y++) {
    alongRow(down, y * width, width, far, row, none, room);
    out.set(row, y * width);
  }
  return out;
}
