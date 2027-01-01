import { describe, expect, it } from 'vitest';

import {
  inColors,
  type Mixing,
  nearestColor,
} from '../../src/adjust/few-colors/mix';
import {
  binsOf,
  exactColors,
  colorTable as tableOf,
} from '../../src/adjust/few-colors/table';

type Rgb = readonly [number, number, number];

/** The table of a picture read whole. */
const colorTable = (
  pixels: { data: Uint8ClampedArray },
  ...ask: [count: number, kept?: readonly Rgb[], mixed?: boolean]
) => tableOf({ exact: exactColors(pixels, 256), bins: binsOf(pixels) }, ...ask);

const picture = (
  width: number,
  height: number,
  color: (x: number, y: number) => readonly number[],
) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = color(x, y);
      data.set([r, g, b, a], (y * width + x) * 4);
    }
  }
  return { width, height, data };
};
/** What a mix comes to over a box, a channel each. */
const meanOf = (
  out: Uint16Array,
  table: readonly Rgb[],
  width: number,
  [x0, y0, side]: [number, number, number],
) => {
  const sum = [0, 0, 0];
  for (let y = y0; y < y0 + side; y++) {
    for (let x = x0; x < x0 + side; x++) {
      table[out[y * width + x]].forEach((v, c) => {
        sum[c] += v;
      });
    }
  }
  return sum.map((v) => v / side ** 2);
};

const CORNERS: Rgb[] = [
  [0, 0, 0],
  [255, 255, 255],
  [255, 0, 0],
  [0, 255, 0],
  [0, 0, 255],
  [255, 255, 0],
  [0, 255, 255],
  [255, 0, 255],
];

describe('the table of a picture', () => {
  it('has a color kept in its place, and the others where they were', () => {
    const hills = picture(120, 90, (x, y) => [
      x * 2,
      y * 2 + 20,
      (x * y) % 160,
    ]);
    const before = colorTable(hills, 12, [], true);
    expect(colorTable(hills, 12, [before[3], before[7]], true)).toEqual(before);
    // As near as a smaller copy's is, it takes that one's place.
    const near: Rgb = [before[5][0] + 1, before[5][1], before[5][2]];
    const after = colorTable(hills, 12, [near], true);
    expect(after).toContainEqual(near);
    expect(
      after.filter((color) => !before.some((b) => `${b}` === `${color}`)),
    ).toEqual([near]);
    // One the picture lacks is in it all the same.
    expect(colorTable(hills, 12, [[255, 0, 255]], true)).toContainEqual([
      255, 0, 255,
    ]);
    expect(colorTable(hills, 12, [[255, 0, 255]], true)).toHaveLength(12);
  });

  it('is the picture’s own colors when it has no more', () => {
    const flag = picture(30, 10, (x) =>
      x < 10 ? [200, 10, 10] : x < 20 ? [250, 250, 250] : [10, 10, 200, 0],
    );
    expect(exactColors(flag, 2)).toEqual([
      [200, 10, 10],
      [250, 250, 250],
    ]);
    expect(exactColors(flag, 1)).toBeNull();
    expect(colorTable(flag, 16)).toEqual([
      [200, 10, 10],
      [250, 250, 250],
    ]);
  });

  it('keeps a small bright thing in a large dull picture, and what the person keeps', () => {
    const dull = picture(200, 200, (x, y) =>
      x < 12 && y < 12
        ? [230, 30 + (x % 3), 30]
        : [90 + ((x * 7 + y * 3) % 40), 100 + ((x + y * 5) % 40), 95],
    );
    const table = colorTable(dull, 8);
    expect(table.length).toBe(8);
    const red = table[nearestColor(table)(230, 31, 30)];
    expect(red[0]).toBeGreaterThan(220);
    expect(red[1]).toBeLessThan(45);
    const held = colorTable(dull, 8, [[0, 120, 255]]);
    expect(held).toContainEqual([0, 120, 255]);
    expect(held).toHaveLength(8);
  });

  it('says a picture of blends nearer than one cut by its widest channel, as more colors are had', () => {
    const sky = picture(256, 64, (x, y) => [x, 90 + y, 255 - (x >> 1)]);
    const off = (count: number) => {
      const table = colorTable(sky, count);
      const out = inColors(sky, table, { mixing: 'none' });
      let sum = 0;
      out.forEach((at, p) => {
        for (let c = 0; c < 3; c++) {
          sum += Math.abs(table[at][c] - sky.data[p * 4 + c]);
        }
      });
      return sum / out.length / 3;
    };
    const [few, some, many] = [off(8), off(32), off(128)];
    expect(few).toBeGreaterThan(some);
    expect(some).toBeGreaterThan(many);
    expect(many).toBeLessThan(5);
  });
});

describe('the shades between', () => {
  for (const mixing of ['even', 'spread', 'woven'] as Mixing[]) {
    it(`come to what they were: ${mixing}`, () => {
      for (const shade of [
        [130, 130, 130],
        [37, 90, 201],
        [222, 180, 75],
      ]) {
        const flat = picture(128, 128, () => shade);
        const out = inColors(flat, CORNERS, { mixing });
        const mean = meanOf(out, CORNERS, 128, [32, 32, 64]);
        mean.forEach((v, c) => {
          expect(Math.abs(v - shade[c]), `${shade}`).toBeLessThanOrEqual(
            mixing === 'woven' ? 3 : 2,
          );
        });
      }
    });
  }

  it('are left as the nearest color with none of it, and less of it is less grain', () => {
    const flat = picture(64, 64, () => [200, 200, 200]);
    const two: Rgb[] = [
      [0, 0, 0],
      [255, 255, 255],
    ];
    const black = (amount: number) =>
      inColors(flat, two, { mixing: 'even', amount }).filter((at) => at === 0)
        .length;
    expect(black(0)).toBe(0);
    expect(black(0.5)).toBeLessThan(black(1));
    expect(black(1) / 4096).toBeCloseTo(55 / 255, 1);
  });

  it('leave what is clear clear, and a color of the table as it is', () => {
    const half = picture(40, 40, (x) => (x < 20 ? [0, 255, 0] : [9, 9, 9, 40]));
    for (const mixing of ['even', 'spread', 'woven', 'none'] as Mixing[]) {
      const out = inColors(half, CORNERS, { mixing });
      for (let p = 0; p < out.length; p++) {
        expect(out[p]).toBe(p % 40 < 20 ? 3 : CORNERS.length);
      }
    }
  });
});
