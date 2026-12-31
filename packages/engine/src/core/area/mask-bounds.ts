import type { PixelBox } from '../../retouch/pixels';

/** Each byte / 255, as `floatsOfBytes`. */
export const BYTE_SHARES = Float32Array.from(
  { length: 256 },
  (_, byte) => byte / 255,
);

/** The alpha a mask's bounds count from: over this byte. */
export const BOUNDS_ABOVE = 8;

/** What is in some rows of a mask. */
export type MaskBand = {
  /** The box round what is over `BOUNDS_ABOVE`; null for none. */
  bounds: PixelBox | null;
  /** How many pixels are over the alpha asked for. */
  filled: number;
  /** Not even a little of any pixel is in it. */
  empty: boolean;
};

/**
 * Some rows of a mask, RGBA or its alphas alone (`stride` 1), read in one
 * go: what is in them, `filled` of it over that alpha, and, with `out`,
 * each alpha as the float it is in a file (a mask of 24 MP is looked at
 * once, not once for each of these).
 */
export function maskBand(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  rows: number,
  over: number,
  out?: Float32Array,
  stride: 1 | 4 = 4,
): MaskBand {
  const columns = new Uint8Array(width);
  let top = -1;
  let bottom = -1;
  let filled = 0;
  let empty = true;
  for (let y = 0, p = 0, i = stride - 1; y < rows; y++) {
    let inRow = false;
    for (let x = 0; x < width; x++, p++, i += stride) {
      const alpha = data[i];
      if (out) out[p] = BYTE_SHARES[alpha];
      if (!alpha) continue;
      empty = false;
      if (alpha > over) filled++;
      if (alpha > BOUNDS_ABOVE) {
        columns[x] = 1;
        inRow = true;
      }
    }
    if (!inRow) continue;
    if (top < 0) top = y;
    bottom = y;
  }
  const left = columns.indexOf(1);
  return {
    filled,
    empty,
    bounds:
      top < 0
        ? null
        : {
            x: left,
            y: top,
            width: columns.lastIndexOf(1) - left + 1,
            height: bottom - top + 1,
          },
  };
}
