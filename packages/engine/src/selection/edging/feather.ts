import { blurInts, blurReach } from './boxes';
import { inCells } from './even';
import {
  byte,
  type MaskPart,
  reaching,
  SQUARE,
  type Steps,
  squaresOf,
} from './plane';

/*
 * A mask's edge made soft: blurred like a Gaussian whose spread is half of
 * `feather` pixels, as every soft edge here is. A wide one is blurred by
 * cells and read between them. Only what is near the edge is worked out.
 */

/** A spread is told by at least this many cells. */
const CELLS = 12;
const FINE = 256;
/** Squares a side of a tile: as few as leave what is read round it small beside it. */
const tileOf = (reach: number) =>
  Math.min(16, Math.max(3, Math.ceil((reach * 6) / SQUARE)));

const cellOf = (sigma: number) => Math.max(1, Math.floor(sigma / CELLS));

export function featherReach(feather: number): number {
  const sigma = feather / 2;
  if (!(sigma >= 0.3)) return 0;
  const cell = cellOf(sigma);
  return (blurReach(sigma / cell) + 2) * cell;
}

export function* feathered(mask: MaskPart, feather: number): Steps<Uint8Array> {
  const out = new Uint8Array(mask.data);
  const sigma = feather / 2;
  if (!(sigma >= 0.3)) return out;
  const { x, y, width, height } = mask;
  const cell = cellOf(sigma);
  const small = inCells(mask, cell);
  yield;
  const reach = featherReach(feather);
  const near = reaching(squaresOf(mask), reach);
  const n = tileOf(reach);
  const side = n * SQUARE;
  const room = blurReach(sigma / cell) + 2;
  const todo = (tx: number, ty: number) => {
    for (let j = ty * n; j < Math.min(near.down, (ty + 1) * n); j++) {
      for (let i = tx * n; i < Math.min(near.across, (tx + 1) * n); i++) {
        const at = j * near.across + i;
        if (near.least[at] !== near.most[at]) return true;
      }
    }
    return false;
  };
  for (let ty = 0; ty * side < height; ty++) {
    for (let tx = 0; tx * side < width; tx++) {
      if (!todo(tx, ty)) continue;
      const right = Math.min(width, (tx + 1) * side);
      const bottom = Math.min(height, (ty + 1) * side);
      const at = (p: number, from: number, start: number) =>
        Math.floor((start + p + 0.5) / cell - 0.5) - from;
      const x0 = Math.max(0, at(tx * side, small.x, x) - room);
      const y0 = Math.max(0, at(ty * side, small.y, y) - room);
      const x1 = Math.min(small.width, at(right - 1, small.x, x) + room + 2);
      const y1 = Math.min(small.height, at(bottom - 1, small.y, y) + room + 2);
      const [w, h] = [x1 - x0, y1 - y0];
      const soft = new Int32Array(w * h);
      for (let j = 0, p = 0; j < h; j++) {
        const row = (y0 + j) * small.width + x0;
        for (let i = 0; i < w; i++, p++) soft[p] = small.data[row + i] * FINE;
      }
      blurInts(soft, w, h, sigma / cell);
      for (let j = ty * side; j < bottom; j++) {
        const fy = Math.min(
          h - 1,
          Math.max(0, (y + j + 0.5) / cell - 0.5 - small.y - y0),
        );
        const cy = Math.floor(fy);
        const v = fy - cy;
        const upper = cy * w;
        const lower = Math.min(h - 1, cy + 1) * w;
        for (let i = tx * side, p = j * width + i; i < right; i++, p++) {
          const fx = Math.min(
            w - 1,
            Math.max(0, (x + i + 0.5) / cell - 0.5 - small.x - x0),
          );
          const cx = Math.floor(fx);
          const u = fx - cx;
          const next = Math.min(w - 1, cx + 1);
          const over =
            soft[upper + cx] + (soft[upper + next] - soft[upper + cx]) * u;
          const under =
            soft[lower + cx] + (soft[lower + next] - soft[lower + cx]) * u;
          out[p] = byte((over + (under - over) * v) / FINE);
        }
      }
      if (n === 16 || tx % 8 === 7) yield;
    }
    yield;
  }
  return out;
}
