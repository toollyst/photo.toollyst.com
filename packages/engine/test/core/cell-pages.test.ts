import { describe, expect, it } from 'vitest';
import { CELL_NUMBERS, CUT, cellPages, HAIR } from '../../src/core/cell-pages';
import type { FaceCells } from '../../src/core/face-cells';

/** Faces of one box each, `boxes` their x, y, width, height. */
const one = (boxes: number[][], cut: number[] = []): FaceCells => ({
  boxes: boxes.flat(),
  from: Int32Array.from(boxes, (_, i) => i),
  to: Int32Array.from(boxes, (_, i) => i + 1),
  cut: boxes.map((_, i) => cut[i] ?? 0),
});

const cellsOf = (cells: Int32Array) =>
  Array.from({ length: cells.length / CELL_NUMBERS }, (_, i) => {
    const [x, y, width, height, across, down, face, kind] = cells.slice(
      i * CELL_NUMBERS,
      (i + 1) * CELL_NUMBERS,
    );
    return { x, y, width, height, across, down, face, kind };
  });

describe('cells put on pages', () => {
  it('puts each face’s fill and then its hair, in the order they are laid, beside cells about as high', () => {
    const { cells, pages, width, height } = cellPages(
      one([
        [5, 6, 30, 20],
        [50, 60, 25, 9],
        [70, 80, 10, 19],
      ]),
      100,
    );
    expect(
      cellsOf(cells).map(({ face, kind, across, down }) => [
        face,
        kind,
        across,
        down,
      ]),
    ).toEqual([
      [0, 0, 0, 0],
      [0, HAIR, 30, 0],
      // Half as high: a row of its own, under the first.
      [1, 0, 0, 20],
      [1, HAIR, 25, 20],
      // Back in the first.
      [2, 0, 60, 0],
      [2, HAIR, 70, 0],
    ]);
    expect(cellsOf(cells)[0]).toMatchObject({
      x: 5,
      y: 6,
      width: 30,
      height: 20,
    });
    expect(pages).toEqual([{ from: 0, to: 6, height: 29 }]);
    expect([width, height]).toEqual([80, 29]);
  });

  it('puts a box larger than a page in parts, each clipped to its own', () => {
    const { cells, pages } = cellPages(one([[10, 20, 250, 120]]), 100);
    const parts = cellsOf(cells);
    expect(parts).toHaveLength(3 * 2 * 2);
    expect(parts.every(({ kind }) => kind & CUT)).toBe(true);
    for (const part of [0, HAIR]) {
      const of = parts.filter(({ kind }) => (kind & HAIR) === part);
      const area = of.reduce(
        (sum, { width, height }) => sum + width * height,
        0,
      );
      expect(area).toBe(250 * 120);
    }
    // The fill of a part is laid before its hair.
    expect(parts.map(({ kind }) => kind & HAIR)).toEqual(
      Array.from({ length: 12 }, (_, i) => i % 2),
    );
    expect(pages.length).toBeGreaterThan(5);
  });

  it('puts no cell over another or past a page, and every one on one page, in order', () => {
    let seed = 7;
    const random = (most: number) => {
      seed = (seed * 16807) % 2147483647;
      return 1 + (seed % most);
    };
    const boxes = Array.from({ length: 400 }, () => [
      random(900),
      random(900),
      random(90),
      random(70),
    ]);
    const side = 128;
    const { cells, pages, width, height } = cellPages(one(boxes, [1]), side);
    const all = cellsOf(cells);
    expect(all).toHaveLength(800);
    expect(all.map(({ face }) => face)).toEqual(
      Array.from({ length: 800 }, (_, i) => i >> 1),
    );
    expect(all[0].kind & CUT).toBe(CUT);
    expect(all[2].kind & CUT).toBe(0);
    let next = 0;
    for (const page of pages) {
      expect(page.from).toBe(next);
      next = page.to;
      const on = all.slice(page.from, page.to);
      const taken = new Uint8Array(side * side);
      for (const cell of on) {
        expect(cell.across + cell.width).toBeLessThanOrEqual(width);
        expect(cell.down + cell.height).toBeLessThanOrEqual(page.height);
        for (let y = 0; y < cell.height; y++) {
          for (let x = 0; x < cell.width; x++) {
            taken[(cell.down + y) * side + cell.across + x]++;
          }
        }
      }
      expect(Math.max(...taken)).toBe(1);
      expect(page.height).toBeLessThanOrEqual(height);
    }
    expect(next).toBe(800);
    expect(Math.max(width, height)).toBeLessThanOrEqual(side);
  });

  it('fills most of a page', () => {
    // Boxes as a star's slanted faces are cut to: from a strip to a few tiles.
    const boxes = Array.from({ length: 9000 }, (_, i) => [
      0,
      0,
      20 + ((i * 37) % 160),
      10 + ((i * 53) % 90),
    ]);
    const side = 4096;
    const { pages } = cellPages(one(boxes), side);
    const area = boxes.reduce((sum, [, , w, h]) => sum + w * h * 2, 0);
    expect(area / (pages.length * side * side)).toBeGreaterThan(0.75);
  });

  it('makes no page of nothing', () => {
    expect(cellPages(one([]), 100).pages).toEqual([]);
  });
});
