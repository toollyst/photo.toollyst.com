import { describe, expect, it } from 'vitest';

import {
  passesSide,
  rowBands,
  tileBoxes,
} from '../../../src/core/pixels/picture-tiles';

describe('tiles of a picture', () => {
  it('is the whole picture when it fits', () => {
    expect(tileBoxes(16384, 900, 16384)).toEqual([
      { x: 0, y: 0, width: 16384, height: 900 },
    ]);
    expect(passesSide(16384, 900, 16384)).toBe(false);
    expect(passesSide(16385, 900, 16384)).toBe(true);
  });

  it('cuts as evenly as whole pixels let, row by row', () => {
    const tiles = tileBoxes(30001, 20000, 16384);
    expect(tiles.map(({ width, height }) => [width, height])).toEqual([
      [15001, 10000],
      [15000, 10000],
      [15001, 10000],
      [15000, 10000],
    ]);
    expect(tiles.map(({ x, y }) => [x, y])).toEqual([
      [0, 0],
      [15001, 0],
      [0, 10000],
      [15001, 10000],
    ]);
  });

  it('covers every pixel once at any side', () => {
    for (const [w, h, side] of [
      [7, 5, 2],
      [300000, 300000, 16384],
      [1, 1, 16384],
    ]) {
      const tiles = tileBoxes(w, h, side);
      let area = 0;
      for (const tile of tiles) {
        expect(tile.width).toBeGreaterThan(0);
        expect(tile.width).toBeLessThanOrEqual(side);
        expect(tile.height).toBeLessThanOrEqual(side);
        area += tile.width * tile.height;
      }
      expect(area).toBe(w * h);
    }
  });
});

describe('bands of rows', () => {
  it('stages a 16384 px square (4 GiB of floats) 64 MiB at a time', () => {
    const stride = 16384 * 16;
    const bands = rowBands(16384, stride, 64 * 1024 * 1024);
    expect(bands).toHaveLength(64);
    for (const band of bands) {
      expect(band.rows * stride).toBeLessThanOrEqual(64 * 1024 * 1024);
    }
    expect(bands.reduce((sum, band) => sum + band.rows, 0)).toBe(16384);
  });

  it('takes a row at the least, and the rest last', () => {
    expect(rowBands(3, 100, 10)).toEqual([
      { y: 0, rows: 1 },
      { y: 1, rows: 1 },
      { y: 2, rows: 1 },
    ]);
    expect(rowBands(5, 10, 20)).toEqual([
      { y: 0, rows: 2 },
      { y: 2, rows: 2 },
      { y: 4, rows: 1 },
    ]);
  });
});
