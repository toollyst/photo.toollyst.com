import { describe, expect, test } from 'vitest';

import {
  changeLut,
  changeMask,
  platesLut,
  pressReading,
  totalLut,
} from '../../src/color/inks';
import { pressAsset } from '../../src/color/press';
import { separatePixels } from '../../src/color/separation';
import {
  type ColorSettings,
  cmykOf,
  conversions,
  GAMUT_LIMIT,
  proofLut,
} from '../../src/color/settings';
import type { LutTable } from '../../src/core/color/lut';
import { realPressFile } from './real-press';

/*
 * The numbers other color engines give for the same profile: worked out
 * once with littleCMS 2.19 (black point compensation, no precalculated
 * tables), 0–255 ink and what it shows as.
 */

const COLORS = [
  [0, 0, 0],
  [255, 255, 255],
  [128, 128, 128],
  [0, 0, 255],
  [30, 30, 30],
  [200, 40, 30],
  [30, 140, 220],
  [250, 220, 60],
  [20, 60, 30],
  [240, 200, 180],
];
const KNOWN = {
  relative: {
    ink: [
      [128, 91, 81, 212],
      [1, 0, 0, 0],
      [105, 67, 64, 11],
      [245, 255, 0, 0],
      [85, 53, 47, 209],
      [23, 233, 206, 0],
      [202, 57, 0, 0],
      [7, 11, 196, 0],
      [189, 68, 182, 105],
      [10, 35, 35, 0],
    ],
    shown: [
      [7, 5, 4],
      [253, 254, 255],
      [129, 129, 130],
      [49, 23, 129],
      [29, 28, 28],
      [202, 45, 36],
      [0, 127, 193],
      [250, 221, 60],
      [26, 62, 34],
      [240, 200, 180],
    ],
  },
  perceptual: {
    ink: [
      [119, 86, 77, 211],
      [1, 0, 0, 0],
      [93, 58, 56, 3],
      [230, 255, 0, 0],
      [72, 43, 39, 185],
      [20, 194, 177, 0],
      [160, 45, 1, 0],
      [6, 10, 154, 0],
      [179, 63, 178, 72],
      [10, 29, 29, 0],
    ],
    shown: [
      [13, 10, 7],
      [253, 254, 255],
      [144, 144, 145],
      [64, 22, 128],
      [48, 48, 49],
      [210, 78, 53],
      [74, 143, 200],
      [252, 225, 97],
      [45, 79, 48],
      [240, 206, 189],
    ],
  },
} as const;

const { press } = pressAsset(realPressFile());

/** A table's point, in levels. */
const at = ({ data, size }: LutTable, [r, g, b]: readonly number[]) => {
  const [i, j, k] = [r, g, b].map((v) => Math.round((v / 255) * (size - 1)));
  const p = ((k * size + j) * size + i) * 3;
  return [0, 1, 2].map((c) => Math.round(data[p + c] * 255));
};
const pixels = (colors: readonly (readonly number[])[]) =>
  new Uint8ClampedArray(colors.flatMap((color) => [...color, 255]));

describe('a press’s own profile, as other color engines read it', () => {
  test.each(['relative', 'perceptual'] as const)(
    '%s: the same ink, shown the same',
    (intent) => {
      const { toPress, shown } = conversions({ press, intent });
      COLORS.forEach((color, i) => {
        const ink = toPress(color.map((v) => v / 255));
        const out = shown(ink);
        // Within a level and a half of 255: 0.6 % ink. What it shows as was
        // read from ink in whole levels.
        KNOWN[intent].ink[i].forEach((want, c) => {
          expect(
            Math.abs(ink[c] * 255 - want),
            `${color} ink ${c}`,
          ).toBeLessThan(1.5);
        });
        KNOWN[intent].shown[i].forEach((want, c) => {
          expect(
            Math.abs(out[c] * 255 - want),
            `${color} shown ${c}`,
          ).toBeLessThan(4);
        });
      });
    },
  );

  test('a file’s ink is the press’s to a percent', () => {
    const settings: ColorSettings = { press, intent: 'relative' };
    const { ink } = separatePixels(pixels(COLORS), settings);
    COLORS.forEach((_, i) => {
      KNOWN.relative.ink[i].forEach((want, c) => {
        expect(Math.abs(ink[i * 4 + c] - want)).toBeLessThanOrEqual(3);
      });
    });
  });
});

test.each([20, 30, 40])(
  'ink answers to the color at a dot gain of %i',
  (dotGain) => {
    const of = (...rgb: [number, number, number]) =>
      cmykOf({ cmyk: { dotGain } }, ...rgb) ?? [];
    expect(of(255, 255, 255)).toEqual([0, 0, 0, 0]);
    expect(of(0, 0, 0)[3]).toBeGreaterThan(70);
    const [c, m, y] = of(200, 40, 30);
    expect(m).toBeGreaterThan(c + 40);
    expect(y).toBeGreaterThan(c + 40);
    // A mid gray needs less ink the more it grows.
    expect(of(128, 128, 128)[0]).toBeLessThan(55);
  },
);

describe('what a press does to a picture', () => {
  const settings: ColorSettings = { press, intent: 'relative' };
  const PLAIN = [160, 150, 140];
  const VIVID = [0, 0, 255];
  const NEAR = [40, 190, 60];

  test('a plate alone is its film, several are their inks, all are the proof', () => {
    const black = platesLut(settings, ['k']);
    expect(at(black, [255, 255, 255])).toEqual([255, 255, 255]);
    expect(at(black, [0, 0, 0])[0]).toBeLessThan(60);
    const [r, g, b] = at(
      platesLut(settings, ['c', 'm']),
      [200, 40, 30].map((v) => Math.round(v / 8) * 8),
    );
    // Without its yellow, red is the magenta under it.
    expect(b).toBeGreaterThan(g + 60);
    expect(r).toBeGreaterThan(b);
    const all = platesLut(settings, ['c', 'm', 'y', 'k']).data;
    const proof = proofLut(settings).data;
    expect(all.every((v, i) => Math.abs(v - proof[i]) < 1e-5)).toBe(true);
  });

  test('what changes is marked by how much, and counted as it is marked', () => {
    const lut = changeLut(settings);
    const [plain, vivid, near] = [PLAIN, VIVID, NEAR].map((c) => at(lut, c));
    expect(new Set(plain).size).toBe(1);
    const colored = ([r, g]: number[]) => r - g;
    expect(colored(near)).toBeGreaterThan(20);
    expect(colored(vivid)).toBeGreaterThan(colored(near));

    const picture = pixels([PLAIN, PLAIN, PLAIN, VIVID]);
    expect(pressReading(picture, settings, 300).changed).toBe(25);
    expect([...changeMask(picture, settings)]).toEqual([0, 0, 0, 255]);
    // What doesn't show isn't counted.
    picture[15] = 0;
    expect(pressReading(picture, settings, 300).changed).toBe(0);
    expect(GAMUT_LIMIT).toBe(4);
  });

  test('ink together is the plates’ sum, marked past the limit', () => {
    const picture = pixels([[0, 0, 0], PLAIN]);
    const total = (cmykOf(settings, 0, 0, 0) ?? []).reduce((a, b) => a + b, 0);
    const reading = pressReading(picture, settings, total - 20);
    expect(Math.abs((reading.most ?? 0) - total)).toBeLessThanOrEqual(2);
    expect(reading.over).toBe(50);
    expect(pressReading(picture, settings, total + 5).over).toBe(0);
    const lut = totalLut(settings, total - 20);
    const [r, g] = at(lut, [0, 0, 0]);
    expect(r).toBeGreaterThan(g + 30);
    expect(new Set(at(lut, PLAIN)).size).toBe(1);
  });
});
