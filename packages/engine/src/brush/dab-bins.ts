import type { Dab } from './dabs';
import { dabReach } from './paint';

/*
 * A stroke's dabs sorted into square tiles of the box they cover, for a
 * GPU pass that stamps them (`render/gpu/paint/dabs.ts`): each pixel reads its
 * tile's list and lays those dabs in order, as `paintedStroke` lays each
 * dab over the pixels from `dabReach` round it. Pure.
 */

export type DabBins = {
  /** Tiles across and down the box. */
  columns: number;
  rows: number;
  /** Where each tile's dabs start in `list`, row by row; one more for the end. */
  starts: Uint32Array;
  /** The dabs (their index) of each tile in turn, in the stroke's order. */
  list: Uint32Array;
};

/**
 * Which of `dabs` may touch each `tile` × `tile` tile of `box` (the part
 * of the picture the stroke covers): those whose reach (`dabReach`, cut
 * to the box) meets it. Dabs that lay no paint are left out.
 */
export function dabBins(
  dabs: readonly Dab[],
  box: { x: number; y: number; width: number; height: number },
  tile: number,
  sampled: boolean,
): DabBins {
  const columns = Math.max(1, Math.ceil(box.width / tile));
  const rows = Math.max(1, Math.ceil(box.height / tile));
  const counts = new Uint32Array(columns * rows);
  /** Each dab's tiles, as [first column, last column, first row, last row], or null. */
  const spans: (readonly [number, number, number, number] | null)[] = dabs.map(
    (dab) => {
      if (dab.alpha <= 0) return null;
      const r = dabReach(dab, sampled);
      const fromX = Math.max(box.x, Math.floor(dab.x - r));
      const toX = Math.min(box.x + box.width, Math.ceil(dab.x + r));
      const fromY = Math.max(box.y, Math.floor(dab.y - r));
      const toY = Math.min(box.y + box.height, Math.ceil(dab.y + r));
      if (toX <= fromX || toY <= fromY) return null;
      return [
        Math.floor((fromX - box.x) / tile),
        Math.floor((toX - 1 - box.x) / tile),
        Math.floor((fromY - box.y) / tile),
        Math.floor((toY - 1 - box.y) / tile),
      ] as const;
    },
  );
  for (const span of spans) {
    if (!span) continue;
    for (let row = span[2]; row <= span[3]; row++) {
      for (let column = span[0]; column <= span[1]; column++) {
        counts[row * columns + column]++;
      }
    }
  }
  const starts = new Uint32Array(columns * rows + 1);
  for (let t = 0; t < counts.length; t++) starts[t + 1] = starts[t] + counts[t];
  const list = new Uint32Array(starts[counts.length]);
  const filled = starts.slice(0, counts.length);
  spans.forEach((span, index) => {
    if (!span) return;
    for (let row = span[2]; row <= span[3]; row++) {
      for (let column = span[0]; column <= span[1]; column++) {
        list[filled[row * columns + column]++] = index;
      }
    }
  });
  return { columns, rows, starts, list };
}
