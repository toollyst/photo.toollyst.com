import { describe, expect, it } from 'vitest';

import {
  crystallize,
  fragment,
  mezzotint,
  pointillize,
} from '../../src/filters/pixelate';

const SIZE = 40;

function picture(color: (x: number, y: number) => [number, number, number]) {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      data.set([...color(x, y), 255], (y * SIZE + x) * 4);
    }
  }
  return { data, width: SIZE, height: SIZE };
}

const colorsIn = (data: Uint8ClampedArray) => {
  const seen = new Set<string>();
  for (let q = 0; q < data.length; q += 4) {
    seen.add(`${data[q]},${data[q + 1]},${data[q + 2]}`);
  }
  return seen;
};

const gradient = () => picture((x, y) => [x * 6, y * 6, 128]);

describe('Pixelate', () => {
  it('crystallizes into flat cells, about one a cell', () => {
    const out = crystallize(gradient(), 10);
    const count = colorsIn(out).size;
    // A 40-pixel square in 10-pixel cells: some 16 to 25 cells show.
    expect(count).toBeGreaterThanOrEqual(12);
    expect(count).toBeLessThanOrEqual(30);
    // The same every time.
    expect(crystallize(gradient(), 10)).toEqual(out);
  });

  it('makes the same cells at half the size, so the preview matches', () => {
    const big = crystallize(gradient(), 10);
    const half = {
      data: new Uint8ClampedArray((SIZE / 2) * (SIZE / 2) * 4),
      width: SIZE / 2,
      height: SIZE / 2,
    };
    for (let y = 0; y < SIZE / 2; y++) {
      for (let x = 0; x < SIZE / 2; x++) {
        half.data.set(
          gradient().data.subarray(
            (y * 2 * SIZE + x * 2) * 4,
            (y * 2 * SIZE + x * 2) * 4 + 4,
          ),
          (y * (SIZE / 2) + x) * 4,
        );
      }
    }
    const small = crystallize(half, 5);
    expect(colorsIn(small).size).toBeCloseTo(colorsIn(big).size, -1);
  });

  it('pointillizes dots on the background', () => {
    const out = pointillize(
      picture(() => [200, 20, 20]),
      12,
      [255, 255, 255],
    );
    const colors = colorsIn(out);
    expect(colors.has('255,255,255')).toBe(true);
    expect(colors.has('200,20,20')).toBe(true);
  });

  it('mezzotints each channel to full or none, as often as it is bright', () => {
    const out = mezzotint(
      picture(() => [64, 192, 0]),
      'dots',
    );
    let red = 0;
    let green = 0;
    for (let q = 0; q < out.length; q += 4) {
      expect([0, 255]).toContain(out[q]);
      red += out[q] / 255;
      green += out[q + 1] / 255;
      expect(out[q + 2]).toBe(0);
    }
    const n = SIZE * SIZE;
    expect(red / n).toBeCloseTo(0.25, 1);
    expect(green / n).toBeCloseTo(0.75, 1);
    // Lines: one threshold a row.
    const lines = mezzotint(
      picture(() => [128, 128, 128]),
      'lines',
    );
    for (let y = 0; y < SIZE; y++) {
      const row = new Set<number>();
      for (let x = 0; x < SIZE; x++) row.add(lines[(y * SIZE + x) * 4]);
      expect(row.size).toBe(1);
    }
  });

  it('fragments a sharp edge into a soft double', () => {
    const halves = picture((x) => (x < SIZE / 2 ? [0, 0, 0] : [255, 255, 255]));
    const out = fragment(halves, 4);
    const at = (x: number) => out[(20 * SIZE + x) * 4];
    expect(at(5)).toBe(0);
    expect(at(35)).toBe(255);
    // Within the offset of the edge: half of each.
    expect(at(18)).toBe(128);
  });
});
