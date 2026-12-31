import { describe, expect, it } from 'vitest';

import {
  applyLut,
  type LutTable,
  lutFromFunction,
  sampleLut,
} from '../../../src/core/color/lut';
import {
  readSmallLut,
  smallLut,
  smallLutBytes,
  tableOfSmallLut,
} from '../../../src/core/color/lut-small';

/*
 * The small table a LUT is looked at by (S-13): kept for every LUT of the
 * person's library, so its picture and its look on the stage never read the
 * file. Up to 33 points a side it is the file's own grid in bytes, a larger
 * 3D table 33 points, curves 256, always over 0–1.
 */

const warm = (r: number, g: number, b: number) => [
  Math.min(1, r * 1.1 + 0.02),
  g ** 1.2,
  b * 0.8 + 0.1 * r,
];

/** The most two tables differ over the colors a photo has, in levels of 255. */
function apart(a: LutTable, b: LutTable) {
  let most = 0;
  for (let i = 0; i < 4000; i++) {
    const [r, g, c] = [
      (i * 37) % 256,
      (i * 91 + 13) % 256,
      (i * 53 + 101) % 256,
    ].map((v) => v / 255);
    const x = sampleLut(a, r, g, c);
    const y = sampleLut(b, r, g, c);
    for (let k = 0; k < 3; k++) {
      const level = (v: number) => Math.min(Math.max(v, 0), 1) * 255;
      most = Math.max(most, Math.abs(level(x[k]) - level(y[k])));
    }
  }
  return most;
}

/** Curves of `size` points a channel over `min`–`max`. */
const curves = (
  size: number,
  curve: (v: number) => number,
  min = 0,
  max = 1,
): LutTable => {
  const data = new Float32Array(size * 3);
  for (let i = 0; i < size; i++) {
    const v = curve(min + ((max - min) * i) / (size - 1));
    data.set([v, v * 0.9, 1 - v], i * 3);
  }
  return {
    dimensions: 1,
    size,
    data,
    min: [min, min, min],
    max: [max, max, max],
  };
};

describe('the small table of a LUT', () => {
  it('is the file’s own grid in bytes up to 33 points a side', () => {
    for (const size of [2, 13, 32, 33]) {
      const table = lutFromFunction(warm, size);
      const small = smallLut(table);
      expect(small).toMatchObject({ dimensions: 3, size });
      expect(small.data.length).toBe(size ** 3 * 3);
      expect(apart(table, tableOfSmallLut(small))).toBeLessThanOrEqual(1);
    }
  });

  it('is 33 points a side for a larger table', () => {
    const table = lutFromFunction(warm, 65);
    const small = smallLut(table);
    expect(small).toMatchObject({ dimensions: 3, size: 33 });
    expect(apart(table, tableOfSmallLut(small))).toBeLessThanOrEqual(2);
  });

  it('is 256 points of the curves for a 1D table', () => {
    const table = curves(65536, (v) => v ** 0.45);
    const small = smallLut(table);
    expect(small).toMatchObject({ dimensions: 1, size: 256 });
    // A photo's own 256 levels are its very points.
    expect(apart(table, tableOfSmallLut(small))).toBeLessThanOrEqual(0.51);
  });

  it('is worked out over 0–1, whatever range the file covers', () => {
    const wide = curves(4096, (v) => Math.sqrt(Math.max(0, v)) / 2, -0.5, 2);
    expect(apart(wide, tableOfSmallLut(smallLut(wide)))).toBeLessThanOrEqual(1);
    const cube: LutTable = {
      ...lutFromFunction((r, g, b) => [r, g, b], 33),
      min: [-1, -1, -1],
      max: [3, 3, 3],
    };
    const small = tableOfSmallLut(smallLut(cube));
    expect(small.min).toEqual([0, 0, 0]);
    expect(small.max).toEqual([1, 1, 1]);
    expect(apart(cube, small)).toBeLessThanOrEqual(1);
  });

  it('holds values past 0–1 to what a picture shows', () => {
    const table = lutFromFunction((r, g, b) => [r * 2, g - 0.5, b], 9);
    const [r, g] = sampleLut(tableOfSmallLut(smallLut(table)), 1, 0, 0);
    expect([r, g]).toEqual([1, 0]);
  });

  it('comes back from its file as it was, and from nothing else', () => {
    const small = smallLut(lutFromFunction(warm, 17));
    const bytes = smallLutBytes(small);
    expect(bytes.length).toBeLessThan(17 ** 3 * 3 + 32);
    expect(readSmallLut(bytes)).toEqual(small);
    expect(readSmallLut(bytes.slice(0, -1))).toBeNull();
    expect(readSmallLut(new Uint8Array(40))).toBeNull();
    // A size no small table has.
    const wrong = bytes.slice();
    wrong[8] = 200;
    expect(readSmallLut(wrong)).toBeNull();
  });

  it('recolors a picture as the file’s table does, within a level', () => {
    const table = lutFromFunction(warm, 33);
    const pixels = Uint8ClampedArray.from({ length: 4096 }, (_, i) =>
      i % 4 === 3 ? 255 : (i * 57) % 256,
    );
    const whole = pixels.slice();
    const small = pixels.slice();
    applyLut(whole, table);
    applyLut(small, tableOfSmallLut(smallLut(table)));
    const most = whole.reduce(
      (max, v, i) => Math.max(max, Math.abs(v - small[i])),
      0,
    );
    expect(most).toBeLessThanOrEqual(1);
  });
});
