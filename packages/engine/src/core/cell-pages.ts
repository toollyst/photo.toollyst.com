import type { FaceCells } from './face-cells';

/*
 * Cells put on pages: a 3D object's faces are drawn many to a canvas, side
 * by side, each in the boxes that show of it (`face-cells.ts`), its fill
 * and the hair of its color round it apart, since they are laid one over
 * the other. A page holds a run of them in the order they are laid, so
 * pages laid in turn lay every one in order; where on its page a cell is
 * changes nothing, so cells about as high share a row (put as they come, a
 * low cell beside a high one left more than half of every page empty).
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
  cells: Int32Array;
  pages: CellPage[];
  /** How far across a page any cell reaches, and down. */
  width: number;
  height: number;
};

/** A cell of the hair of color round a face, not of its fill. */
export const HAIR = 1;
/** A cell its face is drawn past: clipped to it. */
export const CUT = 2;

/** A row of cells on a page: where its next cell goes. */
type Row = { down: number; across: number };

/** How high the row for a cell `height` high is: up to a quarter more than it. */
function rowHeight(height: number) {
  const step = Math.max(1, 2 ** Math.floor(Math.log2(height)) / 4);
  return Math.ceil(height / step) * step;
}

/** The faces' boxes, each once for its fill and once for the hair round it, on pages at most `side` a side; a larger box in parts. */
export function cellPages(
  { boxes, from, to, cut }: FaceCells,
  side: number,
): CellPages {
  let count = 0;
  for (let at = 0; at < boxes.length; at += 4) {
    count +=
      Math.ceil(boxes[at + 2] / side) * Math.ceil(boxes[at + 3] / side) * 2;
  }
  const cells = new Int32Array(count * CELL_NUMBERS);
  const pages: CellPage[] = [];
  const out: CellPages = { cells, pages, width: 0, height: 0 };
  let page: CellPage = { from: 0, to: 0, height: 0 };
  // The page's rows being filled, by how high they are, and where the next one goes.
  const rows = new Map<number, Row>();
  let below = 0;
  /** Where a cell goes: its own row, a new one, else the lowest that holds it; else on a new page. */
  const rowFor = (width: number, height: number): Row => {
    const high = Math.min(side, rowHeight(height));
    const own = rows.get(high);
    if (own && own.across + width <= side) return own;
    if (below + high <= side) {
      const row = { down: below, across: 0 };
      rows.set(high, row);
      below += high;
      return row;
    }
    let least = Number.POSITIVE_INFINITY;
    for (const [each, { across }] of rows) {
      if (each >= height && across + width <= side) {
        least = Math.min(least, each);
      }
    }
    const lowest = rows.get(least);
    if (lowest) return lowest;
    pages.push(page);
    page = { from: page.to, to: page.to, height: 0 };
    rows.clear();
    below = 0;
    return rowFor(width, height);
  };
  const put = (
    x: number,
    y: number,
    width: number,
    height: number,
    face: number,
    kind: number,
  ) => {
    const row = rowFor(width, height);
    const at = page.to * CELL_NUMBERS;
    cells[at] = x;
    cells[at + 1] = y;
    cells[at + 2] = width;
    cells[at + 3] = height;
    cells[at + 4] = row.across;
    cells[at + 5] = row.down;
    cells[at + 6] = face;
    cells[at + 7] = kind;
    page.to++;
    row.across += width;
    page.height = Math.max(page.height, row.down + height);
    out.width = Math.max(out.width, row.across);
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
