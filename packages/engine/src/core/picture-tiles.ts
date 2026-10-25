/*
 * A picture larger than the GPU holds in one texture, cut into tiles that
 * each fit (high-bit-pipeline.md §3: the browser's or the device's limit
 * is never ours), and a read off the GPU cut into bands that each fit one
 * buffer. Pure.
 */

/** A part of a picture in whole pixels. */
export type TileBox = { x: number; y: number; width: number; height: number };

/** `count` cuts of `total` as even as whole pixels let: their starts, and `total` last. */
const cuts = (total: number, count: number) =>
  Array.from({ length: count + 1 }, (_, i) => Math.round((i * total) / count));

/**
 * Boxes that cover `width` × `height` exactly, row by row, each at most
 * `side` px a side, as few as that allows and as even as whole pixels let.
 * One box (the whole picture) when it fits.
 */
export function tileBoxes(
  width: number,
  height: number,
  side: number,
): TileBox[] {
  const limit = Math.max(1, Math.floor(side));
  const across = cuts(width, Math.max(1, Math.ceil(width / limit)));
  const down = cuts(height, Math.max(1, Math.ceil(height / limit)));
  const boxes: TileBox[] = [];
  for (let j = 0; j + 1 < down.length; j++) {
    for (let i = 0; i + 1 < across.length; i++) {
      boxes.push({
        x: across[i],
        y: down[j],
        width: across[i + 1] - across[i],
        height: down[j + 1] - down[j],
      });
    }
  }
  return boxes;
}

/** Whether a `width` × `height` picture needs more than one tile of `side`. */
export const passesSide = (width: number, height: number, side: number) =>
  width > side || height > side;

/**
 * `rows` rows of `rowBytes` each cut into bands of at most `maxBytes`
 * (one row at the least): where each band starts, and its rows.
 */
export function rowBands(
  rows: number,
  rowBytes: number,
  maxBytes: number,
): { y: number; rows: number }[] {
  const each = Math.max(1, Math.floor(maxBytes / Math.max(1, rowBytes)));
  const bands: { y: number; rows: number }[] = [];
  for (let y = 0; y < rows; y += each) {
    bands.push({ y, rows: Math.min(each, rows - y) });
  }
  return bands;
}
