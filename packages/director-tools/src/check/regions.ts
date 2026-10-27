// Blocks of a picture that something flagged, joined where they touch into
// parts of the picture (0–1): what every measure in check says its places
// with. Pure.

import type { Rect } from '@photo/engine';

/** A part of the picture with a problem, 0–1, and how bad. */
export type QualityRegion = { area: Rect; amount: number };

/** A region and the blocks it is made of (their indices, row by row). */
export type BlockRegion = QualityRegion & { blocks: number[] };

/** The region alone, as a measure says it. */
export const regionOnly = ({ area, amount }: QualityRegion): QualityRegion => ({
  area,
  amount,
});

/**
 * Flagged blocks (`flagged[block]` above 0, its amount) of `block` pixels,
 * `columns` × `rows` over a `width` × `height` picture (the last column
 * and row as wide as what is left), joined where they touch: every part
 * of at least `least` blocks, the biggest first, its amount the mean of
 * its blocks' rounded, with its blocks. When the picture is a crop of a
 * larger one, `within` says where (its corner, in pixels) and the larger
 * one's size, and the parts are 0–1 of that.
 */
export function regionsOf(
  flagged: Float32Array,
  columns: number,
  rows: number,
  block: number,
  width: number,
  height: number,
  least: number,
  within: { x: number; y: number; width: number; height: number } = {
    x: 0,
    y: 0,
    width,
    height,
  },
): BlockRegion[] {
  const seen = new Uint8Array(columns * rows);
  const found: BlockRegion[] = [];
  for (let start = 0; start < columns * rows; start++) {
    if (!flagged[start] || seen[start]) continue;
    const queue = [start];
    seen[start] = 1;
    let [x0, y0, x1, y1] = [columns, rows, 0, 0];
    let total = 0;
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i];
      const cx = at % columns;
      const cy = (at - cx) / columns;
      total += flagged[at];
      x0 = Math.min(x0, cx);
      y0 = Math.min(y0, cy);
      x1 = Math.max(x1, cx + 1);
      y1 = Math.max(y1, cy + 1);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= columns || ny >= rows) continue;
        const next = ny * columns + nx;
        if (flagged[next] && !seen[next]) {
          seen[next] = 1;
          queue.push(next);
        }
      }
    }
    if (queue.length < least) continue;
    const round = (v: number) => Math.round(v * 1000) / 1000;
    const left = (within.x + x0 * block) / within.width;
    const top = (within.y + y0 * block) / within.height;
    const right = (within.x + Math.min(width, x1 * block)) / within.width;
    const bottom = (within.y + Math.min(height, y1 * block)) / within.height;
    found.push({
      area: {
        x: round(left),
        y: round(top),
        width: round(right - left),
        height: round(bottom - top),
      },
      amount: Math.round(total / queue.length),
      blocks: queue.sort((a, b) => a - b),
    });
  }
  return found.sort((a, b) => b.blocks.length - a.blocks.length);
}
