import { describe, expect, it } from 'vitest';

import {
  cubeText,
  lutFromFunction,
  parseCube,
  sampleLut,
} from '../../src/core/color/lut';
import { colorPicture, fitLut } from '../../src/core/color/lut-fit';

describe('a color table written', () => {
  it('is read back the same, its title too', () => {
    const table = lutFromFunction((r, g, b) => [r * r, 1 - g, b / 3], 9);
    const read = parseCube(cubeText(table, 'A "warm"\none'));
    expect(read.title).toBe('A  warm  one');
    expect(read.size).toBe(9);
    for (let i = 0; i < table.data.length; i++) {
      expect(read.data[i]).toBeCloseTo(table.data[i], 5);
    }
  });

  it.each([33, 64])(
    'of a picture of colors, %i points a side, says what was done to them, past white too',
    (size) => {
      // More contrast and light: much of it runs into black and white.
      const color = (v: number[]) =>
        v.map((each) => Math.min(1, Math.max(0, (each - 0.45) * 1.7 + 0.55)));
      const { width, height, data } = colorPicture();
      expect(width * height * 4).toBe(data.length);
      for (let i = 0; i < data.length; i += 4) {
        const made = color(
          [data[i], data[i + 1], data[i + 2]].map((v) => v / 255),
        );
        data.set(
          made.map((v) => Math.round(v * 255)),
          i,
        );
      }
      const table = fitLut(data, size);
      const off: number[] = [];
      for (let k = 0; k < 4096; k++) {
        const v = [(k * 97) % 256, (k * 193) % 256, (k * 61) % 256].map(
          (n) => n / 255,
        );
        const got = sampleLut(table, v[0], v[1], v[2]);
        const want = color(v);
        for (let c = 0; c < 3; c++) {
          off.push(Math.abs(Math.min(1, Math.max(0, got[c])) - want[c]) * 255);
        }
      }
      off.sort((a, b) => a - b);
      expect(off[Math.floor(off.length * 0.99)]).toBeLessThan(1.5);
    },
  );
});
