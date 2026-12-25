import type { FaceCells } from './face-cells';

/*
 * Cells put on pages: a 3D object's faces are drawn many to a canvas, side
 * by side, each in the boxes that show of it (`face-cells.ts`), its fill
 * and the hair of its color round it apart, since they are laid one over
 * the other. In rows from the left, in the order they are laid, so a page
 * holds a run of them and the pages laid in turn lay every one in order.
 * Pure.
 */

/** The numbers a cell takes in `CellPages.cells`. */
export const CELL_NUMBERS = 8;

/** A page's cells, by number from `from` up to `to`, and how far down it they reach. */
export type CellPage = { from: number; to: number; height: number };

export type CellPages = {
  /**
   * Each cell's box in the picture (x, y, width, height), its corner on
   * its page (x, y), its face, and what it is of it (`HAIR`, `CUT`).
   */
  cells: number[];
  pages: CellPage[];
  /** How far across a page any cell reaches, and down. */
  width: number;
  height: number;
};

/** A cell of the hair of color round a face, not of its fill. */
export const HAIR = 1;
/** A cell its face is drawn past: clipped to it. */
export const CUT = 2;

/** The faces' boxes, each once for its fill and once for the hair round it, on pages at most `side` a side; a larger box in parts. */
export function cellPages(
  { boxes, from, to, cut }: FaceCells,
  side: number,
): CellPages {
  const out: CellPages = { cells: [], pages: [], width: 0, height: 0 };
  const { cells, pages } = out;
  let page: CellPage = { from: 0, to: 0, height: 0 };
  // The row being filled: where the next cell goes, and the tallest in it.
  let across = 0;
  let down = 0;
  let tall = 0;
  const put = (
    x: number,
    y: number,
    width: number,
    height: number,
    face: number,
    kind: number,
  ) => {
    if (across + width > side) {
      across = 0;
      down += tall;
      tall = 0;
    }
    if (down + height > side) {
      pages.push(page);
      page = { from: page.to, to: page.to, height: 0 };
      across = 0;
      down = 0;
      tall = 0;
    }
    cells.push(x, y, width, height, across, down, face, kind);
    page.to++;
    across += width;
    tall = Math.max(tall, height);
    page.height = Math.max(page.height, down + height);
    out.width = Math.max(out.width, across);
    out.height = Math.max(out.height, page.height);
  };
  for (let face = 0; face < from.length; face++) {
    for (let box = from[face]; box < to[face]; box++) {
      const at = box * 4;
      const [x, y] = [boxes[at], boxes[at + 1]];
      const [width, height] = [boxes[at + 2], boxes[at + 3]];
      const whole = width <= side && height <= side;
      const kind = cut[box] || !whole ? CUT : 0;
      for (let oy = 0; oy < height; oy += side) {
        for (let ox = 0; ox < width; ox += side) {
          const w = Math.min(side, width - ox);
          const h = Math.min(side, height - oy);
          put(x + ox, y + oy, w, h, face, kind);
          put(x + ox, y + oy, w, h, face, kind | HAIR);
        }
      }
    }
  }
  if (page.to > page.from) pages.push(page);
  return out;
}
