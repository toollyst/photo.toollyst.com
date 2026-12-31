import { describe, expect, it } from 'vitest';

import {
  applyLut,
  LUT_FILE_TYPE,
  type LutTable,
  lutAsset,
  lutFileBytes,
  lutFromFunction,
  MAX_LUT_3D,
  parseCube,
  readLutFile,
  sampleLut,
} from '../../../src/core/color/lut';

/*
 * RT-97 (the user's decision, 2026-10-23): a LUT is kept as the .cube
 * file's own grid (up to Adobe's 256 points a side) in float32, as an
 * asset the step names, never resampled to 17 points of bytes. Values past
 * 0–1 stay; the file's DOMAIN_MIN/MAX is the input range it covers.
 */

/** A .cube file of a 3D table, `size` points a side, from a color function. */
function cube(
  size: number,
  color: (r: number, g: number, b: number) => number[],
  head: string[] = [],
) {
  const lines = [...head, `LUT_3D_SIZE ${size}`];
  const last = size - 1;
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        lines.push(color(r / last, g / last, b / last).join(' '));
      }
    }
  }
  return lines.join('\n');
}

describe('parseCube', () => {
  it('keeps the file’s own grid and its floats, past 0–1 too', () => {
    const lut = parseCube(
      cube(33, (r, g, b) => [r * 1.5, g - 0.25, b], ['TITLE "Wide"']),
    );
    expect(lut.title).toBe('Wide');
    expect(lut.dimensions).toBe(3);
    expect(lut.size).toBe(33);
    expect(lut.data).toBeInstanceOf(Float32Array);
    expect(lut.data.length).toBe(33 ** 3 * 3);
    // The last point: 1.5, 0.75, 1, not clipped.
    expect([...lut.data.slice(-3)]).toEqual([1.5, 0.75, 1]);
    expect(lut.data[1]).toBe(-0.25);
  });

  it('reads Adobe’s largest table, 256 points a side', () => {
    expect(MAX_LUT_3D).toBe(256);
    // 16.7 million lines: given as the file's bytes (a string of a real
    // one is near the longest a string may be), one line over and over.
    const head = new TextEncoder().encode('LUT_3D_SIZE 256\n');
    const line = new TextEncoder().encode('0.25 1.5 -0.125\n');
    const bytes = new Uint8Array(head.length + line.length * 256 ** 3);
    bytes.set(head);
    bytes.set(line, head.length);
    for (let filled = line.length; filled < bytes.length - head.length; ) {
      const more = Math.min(filled, bytes.length - head.length - filled);
      bytes.copyWithin(head.length + filled, head.length, head.length + more);
      filled += more;
    }
    const lut = parseCube(bytes);
    expect(lut.size).toBe(256);
    expect(lut.data.length).toBe(256 ** 3 * 3);
    expect([...lut.data.slice(-3)]).toEqual([0.25, 1.5, -0.125]);
    expect(() =>
      parseCube(
        cube(2, (r, g, b) => [r, g, b]).replace(
          'LUT_3D_SIZE 2',
          'LUT_3D_SIZE 257',
        ),
      ),
    ).toThrow(/257/);
  }, 60_000);

  it('keeps the input range the file says', () => {
    const lut = parseCube(
      cube(2, (r, g, b) => [r, g, b], ['DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 2 2 4']),
    );
    expect(lut.min).toEqual([0, 0, 0]);
    expect(lut.max).toEqual([2, 2, 4]);
  });
});

describe('sampleLut', () => {
  it('reads between the grid points, the input in the file’s range', () => {
    const table = parseCube(
      cube(2, (r, g, b) => [r, g, b], ['DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 2 2 2']),
    );
    // 0.5 of a 0–2 range is a quarter of the way along.
    const [r, g, b] = sampleLut(table, 0.5, 1, 2);
    expect(r).toBeCloseTo(0.25, 6);
    expect(g).toBeCloseTo(0.5, 6);
    expect(b).toBeCloseTo(1, 6);
  });

  it('takes the edge for a color past the range', () => {
    const table = parseCube(cube(3, (r, g, b) => [r * 2, g, b]));
    const [r] = sampleLut(table, 1.4, 0, 0);
    expect(r).toBeCloseTo(2, 6);
  });

  it('reads 1D curves channel by channel, unclipped', () => {
    const table = parseCube(
      ['LUT_1D_SIZE 3', '0 0 0', '0.75 0.5 0.25', '1.5 1 0.5'].join('\n'),
    );
    expect(table.dimensions).toBe(1);
    const [r, g, b] = sampleLut(table, 0.25, 0.5, 1);
    expect(r).toBeCloseTo(0.375, 6);
    expect(g).toBeCloseTo(0.5, 6);
    expect(b).toBeCloseTo(0.5, 6);
  });
});

describe('lutFromFunction', () => {
  it('makes a float table, nothing clipped', () => {
    const table = lutFromFunction((r, g, b) => [r * 2 - 0.5, g, b]);
    expect(table.data).toBeInstanceOf(Float32Array);
    expect(table.dimensions).toBe(3);
    expect(table.min).toEqual([0, 0, 0]);
    expect(table.max).toEqual([1, 1, 1]);
    expect(table.data[0]).toBe(-0.5);
    expect(sampleLut(table, 1, 0, 0)[0]).toBeCloseTo(1.5, 6);
  });

  it('makes the grid asked', () => {
    const table = lutFromFunction((r, g, b) => [r, g, b], 33);
    expect(table.size).toBe(33);
    expect(table.data.length).toBe(33 ** 3 * 3);
  });
});

describe('applyLut', () => {
  it('recolors 8-bit pixels through the float table', () => {
    const table = parseCube(cube(17, (r, g, b) => [1 - r, 1 - g, 1 - b]));
    const pixels = new Uint8ClampedArray([0, 128, 255, 200, 30, 60, 90, 255]);
    applyLut(pixels, table);
    expect([...pixels]).toEqual([255, 127, 0, 200, 225, 195, 165, 255]);
  });

  it('reads the input in the file’s range', () => {
    const table = parseCube(
      cube(2, (r, g, b) => [r, g, b], ['DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 2 2 2']),
    );
    const pixels = new Uint8ClampedArray([255, 0, 102, 255]);
    applyLut(pixels, table);
    expect([...pixels]).toEqual([128, 0, 51, 255]);
  });
});

describe('the LUT as an asset', () => {
  const tables: LutTable[] = [
    parseCube(
      cube(5, (r, g, b) => [r * 3 - 1, g / 7, b], [
        'DOMAIN_MIN -0.5 0 0',
        'DOMAIN_MAX 1 2 1.5',
      ]),
    ),
    parseCube(['LUT_1D_SIZE 2', '0 0 0', '1.25 1 0.75'].join('\n')),
  ];

  for (const table of tables) {
    it(`keeps a ${table.dimensions}D table exactly, floats and range`, () => {
      const back = readLutFile(lutFileBytes(table));
      expect(back).not.toBeNull();
      expect(back?.dimensions).toBe(table.dimensions);
      expect(back?.size).toBe(table.size);
      expect(back?.min).toEqual(table.min);
      expect(back?.max).toEqual(table.max);
      expect([...(back?.data ?? [])]).toEqual([...table.data]);
    });
  }

  it('is not a table when the bytes are not one', () => {
    expect(readLutFile(new Uint8Array(10))).toBeNull();
    const bytes = lutFileBytes(tables[0]);
    expect(readLutFile(bytes.slice(0, bytes.length - 4))).toBeNull();
  });

  it('is named by what it holds', async () => {
    const one = lutAsset(tables[0]);
    const same = lutAsset(
      parseCube(
        cube(5, (r, g, b) => [r * 3 - 1, g / 7, b], [
          'DOMAIN_MIN -0.5 0 0',
          'DOMAIN_MAX 1 2 1.5',
        ]),
      ),
    );
    const other = lutAsset(tables[1]);
    expect(one.id).toBe(same.id);
    expect(one.id).not.toBe(other.id);
    expect(one.blob.type).toBe(LUT_FILE_TYPE);
    const back = readLutFile(await one.blob.arrayBuffer());
    expect(back?.size).toBe(5);
  });
});
