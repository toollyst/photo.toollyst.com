import type { Size } from '../../core/types';
import type { PixelBox } from '../../retouch/pixels';
import { UNSURE } from './trimap';

/*
 * A picture looked at in squares that overlap, the seams between them where
 * each has seen what is round it: from one to the next over `LAP` pixels in
 * the middle of what both saw.
 */

/** Pixels a side of a square, and over how many one goes over into the next. */
export const SIDE = 384;
export const LAP = 48;

/** Where the squares begin along a side, evenly. */
export function startsAlong(length: number): number[] {
  if (length <= SIDE) return [0];
  const count = Math.ceil((length - LAP) / (SIDE - LAP));
  return Array.from({ length: count }, (_, i) =>
    Math.round((i * (length - SIDE)) / (count - 1)),
  );
}

/** How much each pixel of the `i`th square counts along a side (0–1): with its neighbours', always one. */
export function sharesAlong(
  starts: readonly number[],
  i: number,
  length: number,
): Float32Array {
  const start = starts[i];
  const shares = new Float32Array(Math.min(SIDE, length)).fill(1);
  const seam = (a: number, b: number) => (a + SIDE + b) / 2;
  const before = i > 0 ? seam(starts[i - 1], start) : null;
  const after = i < starts.length - 1 ? seam(start, starts[i + 1]) : null;
  for (let x = 0; x < shares.length; x++) {
    const at = start + x + 0.5;
    let share = 1;
    if (before !== null) share = Math.min(share, (at - before) / LAP + 0.5);
    if (after !== null) share = Math.min(share, (after - at) / LAP + 0.5);
    shares[x] = Math.max(0, share);
  }
  return shares;
}

/** One square: where it lies, and how much each of its columns and rows counts. */
export type Tile = PixelBox & { across: Float32Array; down: Float32Array };

/**
 * The squares of a picture with something to ask in them, by a trimap of
 * cells over all of it (`grid`, `size` across).
 */
export function tilesOf(picture: Size, grid: Uint8Array, size: Size): Tile[] {
  const xs = startsAlong(picture.width);
  const ys = startsAlong(picture.height);
  const [sx, sy] = [size.width / picture.width, size.height / picture.height];
  const isAsked = (x: number, y: number, width: number, height: number) => {
    const right = Math.min(size.width, Math.ceil((x + width) * sx));
    const bottom = Math.min(size.height, Math.ceil((y + height) * sy));
    for (let j = Math.floor(y * sy); j < bottom; j++) {
      const row = grid.subarray(
        j * size.width + Math.floor(x * sx),
        j * size.width + right,
      );
      if (row.includes(UNSURE)) return true;
    }
    return false;
  };
  return ys.flatMap((y, j) =>
    xs.flatMap((x, i) => {
      const width = Math.min(SIDE, picture.width);
      const height = Math.min(SIDE, picture.height);
      if (!isAsked(x, y, width, height)) return [];
      return {
        x,
        y,
        width,
        height,
        across: sharesAlong(xs, i, picture.width),
        down: sharesAlong(ys, j, picture.height),
      };
    }),
  );
}
