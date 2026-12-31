import { describe, expect, it } from 'vitest';

import { fillPolygon } from '../../../src/core/path/fill-polygon';

const filled = (cells: Uint8Array) => cells.reduce((sum, n) => sum + n, 0);

describe('fillPolygon', () => {
  it('fills the cells whose middles are inside', () => {
    const cells = new Uint8Array(10 * 10);
    fillPolygon(
      [
        { x: 2, y: 3 },
        { x: 6, y: 3 },
        { x: 6, y: 5 },
        { x: 2, y: 5 },
      ],
      10,
      10,
      cells,
    );
    expect(filled(cells)).toBe(8);
    expect(cells[3 * 10 + 2]).toBe(1);
    expect(cells[3 * 10 + 6]).toBe(0);
    expect(cells[5 * 10 + 2]).toBe(0);
  });

  it('fills a triangle about its area, clipped to the grid, with the value asked', () => {
    const cells = new Uint8Array(100 * 100);
    fillPolygon(
      [
        { x: -50, y: 0 },
        { x: 50, y: 100 },
        { x: 50, y: 0 },
      ],
      100,
      100,
      cells,
      255,
    );
    expect(cells[10 * 100 + 40]).toBe(255);
    expect(cells[90 * 100 + 10]).toBe(0);
    // Half the 100 × 100 triangle lies on the grid: 3 750 cells.
    expect(Math.abs(filled(cells) / 255 - 3750)).toBeLessThan(100);
  });

  it('leaves out what is not an outline', () => {
    const cells = new Uint8Array(4);
    fillPolygon([{ x: 0, y: 0 }], 2, 2, cells);
    expect(filled(cells)).toBe(0);
  });
});
