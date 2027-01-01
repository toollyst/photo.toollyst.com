import { discreteGaussian } from '../../../filters/small-blur';

/*
 * The broad color of a tile a model drew again put back to the picture's own. The
 * model moves whole areas a little: a face with no noise in it comes back
 * 2 to 3 levels brighter, each channel its own, and one lifted two stops
 * out of the dark looks yellow. Noise is even over an area, so the mean of
 * a wide one is the picture's true color: what the model changed there is
 * taken off again, and only the fine structure it drew is kept. Pure, on
 * RGB planes of 0–1.
 */

/** The areas compared, in pixels a side. */
const CELL = 16;
/** How far the differences are evened out, in cells: areas about 64 px wide. */
const SPREAD = 2;

/** `drawn` (what the model made of `seen`, both `width` × `height` planes) with the broad color of `seen`, in place. */
export function keepBroadColor(
  seen: ArrayLike<number>,
  drawn: Float32Array,
  width: number,
  height: number,
) {
  const across = Math.max(1, Math.round(width / CELL));
  const down = Math.max(1, Math.round(height / CELL));
  const count = width * height;
  // Where each pixel lies between the cells' middles.
  const [columns, rows] = [between(width, across), between(height, down)];
  for (let c = 0; c < 3; c++) {
    const off = apart(seen, drawn, c * count, width, height, across, down);
    evened(off, across, down);
    for (let y = 0; y < height; y++) {
      const top = rows.at[y] * across;
      const bottom = rows.next[y] * across;
      const ty = rows.share[y];
      for (let x = 0; x < width; x++) {
        const left = columns.at[x];
        const right = columns.next[x];
        const tx = columns.share[x];
        const upper = off[top + left] * (1 - tx) + off[top + right] * tx;
        const lower = off[bottom + left] * (1 - tx) + off[bottom + right] * tx;
        drawn[c * count + y * width + x] += upper * (1 - ty) + lower * ty;
      }
    }
  }
}

/** The mean of `seen` less that of `drawn` in each cell of one plane. */
function apart(
  seen: ArrayLike<number>,
  drawn: ArrayLike<number>,
  from: number,
  width: number,
  height: number,
  across: number,
  down: number,
): Float32Array {
  const sums = new Float32Array(across * down);
  const counts = new Float32Array(across * down);
  for (let y = 0; y < height; y++) {
    const row = Math.min(down - 1, Math.floor((y * down) / height)) * across;
    for (let x = 0; x < width; x++) {
      const cell = row + Math.min(across - 1, Math.floor((x * across) / width));
      const p = from + y * width + x;
      sums[cell] += seen[p] - drawn[p];
      counts[cell]++;
    }
  }
  return sums.map((sum, cell) => sum / counts[cell]);
}

/** Cells blurred into their neighbours, their edge going on past it, in place. */
function evened(cells: Float32Array, across: number, down: number) {
  const weights = discreteGaussian(SPREAD);
  const clamp = (at: number, size: number) =>
    Math.min(size - 1, Math.max(0, at));
  const pass = (read: (x: number, y: number, n: number) => number) => {
    const out = new Float32Array(cells.length);
    for (let y = 0; y < down; y++) {
      for (let x = 0; x < across; x++) {
        let sum = 0;
        for (const [n, w] of weights.entries()) {
          sum += w * (n ? read(x, y, n) + read(x, y, -n) : read(x, y, 0));
        }
        out[y * across + x] = sum;
      }
    }
    cells.set(out);
  };
  pass((x, y, n) => cells[y * across + clamp(x + n, across)]);
  pass((x, y, n) => cells[clamp(y + n, down) * across + x]);
}

/** For each of `size` pixels, the two of `cells` cells it lies between and how far to the second. */
function between(size: number, cells: number) {
  const at = new Int32Array(size);
  const next = new Int32Array(size);
  const share = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const place = Math.max(0, ((i + 0.5) * cells) / size - 0.5);
    at[i] = Math.min(cells - 1, Math.floor(place));
    next[i] = Math.min(cells - 1, at[i] + 1);
    share[i] = place - at[i];
  }
  return { at, next, share };
}
