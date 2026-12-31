import type { Artboard, Size } from '../types';

/*
 * The parts of a picture that save as files (or pages) of their own: the
 * cells of a split's grid, or the artboards of a design. Both are pixel
 * rectangles of the picture, so one encoder cuts and saves either.
 */

/** A part of the picture saved on its own, in whole pixels; artboards are named. */
export type Piece = {
  name?: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** A grid of `columns` × `rows` cells over the picture, in reading order. Edges land on whole pixels. */
export function gridPieces(size: Size, columns: number, rows: number): Piece[] {
  const pieces: Piece[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = Math.round((size.width * column) / columns);
      const y = Math.round((size.height * row) / rows);
      pieces.push({
        x,
        y,
        width: Math.round((size.width * (column + 1)) / columns) - x,
        height: Math.round((size.height * (row + 1)) / rows) - y,
      });
    }
  }
  return pieces;
}

/**
 * Artboards as pieces of a picture `scale` times the size they were given
 * for (a preview is smaller), on whole pixels, at least one pixel each.
 */
export function artboardPieces(
  boards: readonly Artboard[],
  scale = 1,
): Piece[] {
  return boards.map(({ name, x, y, width, height }) => {
    const left = Math.round(x * scale);
    const top = Math.round(y * scale);
    return {
      name,
      x: left,
      y: top,
      width: Math.max(1, Math.round((x + width) * scale) - left),
      height: Math.max(1, Math.round((y + height) * scale) - top),
    };
  });
}

/**
 * The pieces a picture of `size` saves as: its artboards when it has any
 * (they are the design's pages, so they win over a split), else its
 * split's cells, else none (the picture is one file).
 */
export function piecesOf(
  size: Size,
  settings: {
    artboards: readonly Artboard[] | null;
    split: { columns: number; rows: number } | null;
  },
): Piece[] {
  if (settings.artboards?.length) return artboardPieces(settings.artboards);
  const split = settings.split;
  if (!split || split.columns * split.rows <= 1) return [];
  return gridPieces(size, split.columns, split.rows);
}

/** The box around artboards, from the top left of the canvas; null for none. */
export function artboardsExtent(boards: readonly Artboard[]): Size | null {
  if (!boards.length) return null;
  return {
    width: Math.max(...boards.map((board) => board.x + board.width)),
    height: Math.max(...boards.map((board) => board.y + board.height)),
  };
}
