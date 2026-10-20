import { describe, expect, test } from 'vitest';
import { decodeTiff, encodeCmykTiff } from '../../src/codecs/tiff';
import { readIcc } from '../../src/color/icc-file';
import { separatePixels } from '../../src/color/separation';
import { cmykOf, GAMUT_LIMIT, gamutDistance } from '../../src/color/settings';

const COLORS = [
  [255, 255, 255, 255],
  [0, 0, 0, 255],
  [200, 40, 30, 255],
  [40, 120, 200, 128],
  [128, 128, 128, 255],
  [90, 160, 70, 0],
];

describe('separating pictures for the press', () => {
  test('pixels become the ink the Info panel says, with the press profile', () => {
    const pixels = new Uint8ClampedArray(COLORS.flat());
    const { ink, alpha, icc } = separatePixels(pixels);
    expect(readIcc(icc).model).toBe('cmyk');
    expect([...alpha]).toEqual(COLORS.map((c) => c[3]));
    // White is (all but) no ink; the others as cmykOf says, to a percent or two.
    expect(Math.max(...ink.subarray(0, 4))).toBeLessThanOrEqual(1);
    for (const [p, [r, g, b]] of COLORS.entries()) {
      const want = cmykOf(undefined, r, g, b) ?? [];
      for (let c = 0; c < 4; c++)
        expect(
          Math.abs((ink[p * 4 + c] / 255) * 100 - want[c]),
        ).toBeLessThanOrEqual(2);
    }
  });

  test('a CMYK TIFF written and read back shows close to what it was', async () => {
    const pixels = new Uint8ClampedArray(COLORS.flat());
    const { ink, alpha, icc } = separatePixels(pixels);
    const file = encodeCmykTiff(
      { ink, alpha, width: COLORS.length, height: 1 },
      300,
      icc,
    );
    const read = await decodeTiff(file);
    expect(read.width).toBe(COLORS.length);
    for (const [p, color] of COLORS.entries()) {
      expect(read.data[p * 4 + 3]).toBe(color[3]);
      // What the press prints comes back within a few levels.
      if (gamutDistance(undefined, color[0], color[1], color[2]) >= GAMUT_LIMIT)
        continue;
      for (let c = 0; c < 3; c++)
        expect(Math.abs(read.data[p * 4 + c] - color[c])).toBeLessThanOrEqual(
          3,
        );
    }
    // The press's black is not quite black, and the red is still red.
    expect(read.data[4]).toBeLessThan(20);
    expect(read.data[8]).toBeGreaterThan(150);
    expect(read.data[9]).toBeLessThan(90);
  });

  test('a CMYK TIFF without a profile reads through the default press', async () => {
    const ink = Uint8Array.of(0, 0, 0, 0, 255, 0, 0, 0);
    const file = encodeCmykTiff(
      { ink, width: 2, height: 1 },
      72,
      new Uint8Array(),
    );
    const read = await decodeTiff(file);
    expect([...read.data.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
    // Full cyan: blue-green, no red.
    expect(read.data[4]).toBeLessThan(60);
    expect(read.data[6]).toBeGreaterThan(read.data[4] + 100);
  });
});
