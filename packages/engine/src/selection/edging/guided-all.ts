import type { Size } from '../../core/types';
import { type DepthMap, depthAt } from '../depth';
import { Cells, FULL, PER_CELL, SIDE } from './cells';
import { type CellGrid, cellsRound, guidedLines, ontoPixels } from './guided';
import { PixelBlocks } from './pixels';
import type { ReadPixels, Steps } from './plane';
import { cellsFor, EPS } from './radius';

/*
 * A depth model's map put on the picture's own pixels: the color guided
 * filter (`guided.ts`) over all of it, one way everywhere. The map's cells
 * are pixels wide and their edges soft; the colors say where a thing ends.
 * It is the depth itself that is found again, not what is made of it, so a
 * floor going away goes away as slowly as it did, and it is done once for a
 * picture whatever is in focus.
 */

/** How far round a pixel its colors are looked at, in cells of the map. */
const REACH = 4;

/** A picture's depth at each of its pixels: a word, `FULL` for 100. */
export type FineDepth = Size & { data: Uint16Array };

/** A depth as `FineDepth` holds it, 0–100. */
export const fineDepthOf = (word: number) => (word * 100) / FULL;

/** The picture's colors by cells, and how deep each cell is, in words. */
class DepthCells implements CellGrid {
  readonly across: number;
  readonly down: number;
  readonly cell: number;
  private readonly done = new WeakSet<Uint16Array>();

  constructor(
    private readonly colors: Cells,
    private readonly map: DepthMap,
    private readonly size: Size,
  ) {
    this.across = colors.across;
    this.down = colors.down;
    this.cell = colors.cell;
  }

  block(column: number, row: number): Uint16Array {
    const block = this.colors.block(column, row);
    if (!this.done.has(block)) {
      this.done.add(block);
      this.deepen(block, column * SIDE, row * SIDE);
    }
    return block;
  }

  /** Each cell's mean depth, read at a few of its pixels. */
  private deepen(block: Uint16Array, left: number, top: number) {
    const { map, size, cell } = this;
    const taps = Math.min(4, cell);
    const middles = (first: number, side: number, cells: number) => {
      const start = first * cell;
      const wide = Math.min(side, start + cell) - start;
      return Array.from(
        { length: taps },
        (_, k) => ((start + ((k + 0.5) * wide) / taps) / side) * cells - 0.5,
      );
    };
    const across = Array.from(
      { length: Math.min(SIDE, this.across - left) },
      (_, i) => middles(left + i, size.width, map.width),
    );
    for (let j = 0; j < SIDE && top + j < this.down; j++) {
      const down = middles(top + j, size.height, map.height);
      for (const [i, xs] of across.entries()) {
        let sum = 0;
        for (const y of down) for (const x of xs) sum += depthAt(map, x, y);
        block[(j * SIDE + i) * PER_CELL + PER_CELL - 1] = Math.round(
          (sum / taps ** 2 / 100) * FULL,
        );
      }
    }
  }
}

/** A tile worked out at once, in pixels: as the picture is read. */
const TILE = 512;

/** The map as fine as the picture is, a tile at a time. `read` hands over its pixels. */
export function* depthByColor(
  map: DepthMap,
  size: Size,
  read: ReadPixels,
): Steps<FineDepth> {
  const { width, height } = size;
  const pixels = new PixelBlocks(size, read);
  const { cell, reach } = cellsFor(
    REACH * Math.max(width / map.width, height / map.height),
  );
  // What is in is the depth, put in as each block is made: no mask is read.
  const colors = new Cells(pixels, () => {}, cell);
  const cells = new DepthCells(colors, map, size);
  const out = new Uint16Array(width * height);
  const all = new Uint8Array(TILE * TILE).fill(1);
  const found = new Uint16Array(TILE * TILE);
  for (let y = 0; y < height; y += TILE) {
    colors.forgetOver(Math.floor(y / cell) - 2 * reach - 2);
    for (let x = 0; x < width; x += TILE) {
      const box = {
        x,
        y,
        width: Math.min(TILE, width - x),
        height: Math.min(TILE, height - y),
      };
      const lines = guidedLines(
        cells,
        cellsRound(box, cell, cells),
        reach,
        EPS,
      );
      ontoPixels(lines, pixels, box, all, found);
      for (let j = 0; j < box.height; j++) {
        out.set(
          found.subarray(j * box.width, (j + 1) * box.width),
          (y + j) * width + x,
        );
      }
      yield;
    }
  }
  return { width, height, data: out };
}
