import type { Rect } from '../types';

/*
 * Illustrator's 9-slice scaling: guides cut what a symbol draws into nine
 * cells; scaled, the corners keep their size, the edges stretch one way and
 * the middle both. Pure: boxes in, the cells to copy out.
 */

/** Illustrator's guides when first turned on: a quarter in from each side. */
export const NINE_SLICE_GUIDES: Rect = {
  x: 0.25,
  y: 0.25,
  width: 0.5,
  height: 0.5,
};

/** A part of the picture (`from`) copied to a part of the scaled one (`to`), in pixels. */
export type SliceCell = { from: Rect; to: Rect };

/**
 * Three lines across one side: where the drawn part starts, its guides and
 * its end, before and after scaling. Corners wider than the scaled side
 * shrink together, the middle gone.
 */
function cuts(
  start: number,
  size: number,
  near: number,
  far: number,
  k: number,
) {
  const scaled = size * k;
  const fit = Math.min(1, scaled / Math.max(1e-9, near + far));
  const from = [start, start + near, start + size - far, start + size];
  const to = [
    start * k,
    start * k + near * fit,
    start * k + scaled - far * fit,
    start * k + scaled,
  ];
  return { from, to };
}

/**
 * The cells of `drawn` (the part of the picture with something on it, in
 * pixels) cut by `guides` (the middle cell, 0–1 of `drawn`), scaled by
 * `scale`: copy each `from` to its `to` on a picture `scale` times the
 * size. Cells with nothing in them are left out.
 */
export function nineSliceCells(
  drawn: Rect,
  guides: Rect,
  scale: { x: number; y: number },
): SliceCell[] {
  const { across, down } = nineSliceCuts(drawn, guides, scale);
  const cells: SliceCell[] = [];
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      const from = {
        x: across.from[column],
        y: down.from[row],
        width: across.from[column + 1] - across.from[column],
        height: down.from[row + 1] - down.from[row],
      };
      const to = {
        x: across.to[column],
        y: down.to[row],
        width: across.to[column + 1] - across.to[column],
        height: down.to[row + 1] - down.to[row],
      };
      if (from.width <= 0 || from.height <= 0) continue;
      if (to.width <= 0 || to.height <= 0) continue;
      cells.push({ from, to });
    }
  }
  return cells;
}

/** One side's cuts: where its drawn part starts, its guides and its end, before (`from`) and after (`to`) scaling. */
export type SliceCuts = { from: number[]; to: number[] };

/** The lines across and down that cut `drawn` by `guides`, before and after scaling by `scale` (`nineSliceCells`). */
export function nineSliceCuts(
  drawn: Rect,
  guides: Rect,
  scale: { x: number; y: number },
): { across: SliceCuts; down: SliceCuts } {
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  const left = clamp(guides.x);
  const top = clamp(guides.y);
  const right = clamp(1 - Math.max(left, Math.min(1, guides.x + guides.width)));
  const bottom = clamp(
    1 - Math.max(top, Math.min(1, guides.y + guides.height)),
  );
  const across = cuts(
    drawn.x,
    drawn.width,
    left * drawn.width,
    right * drawn.width,
    scale.x,
  );
  const down = cuts(
    drawn.y,
    drawn.height,
    top * drawn.height,
    bottom * drawn.height,
    scale.y,
  );
  return { across, down };
}

/**
 * Where a place `x` on the scaled side falls on the unscaled one, by its
 * cuts (each cell stretched evenly), or null past the drawn part: what a
 * 9-sliced picture reads, pixel by pixel (the GPU engine's way of drawing
 * the cells, all in one pass).
 */
export function slicedSource(
  { from, to }: SliceCuts,
  x: number,
): number | null {
  if (x < to[0] || x >= to[3]) return null;
  for (let k = 0; k < 3; k++) {
    if (x < to[k + 1]) {
      return (
        from[k] + ((x - to[k]) * (from[k + 1] - from[k])) / (to[k + 1] - to[k])
      );
    }
  }
  return null;
}
