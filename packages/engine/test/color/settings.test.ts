import { describe, expect, test } from 'vitest';
import {
  cmykOf,
  colorSettingsOf,
  GAMUT_LIMIT,
  gamutDistance,
  gamutLut,
  pressRange,
  proofLut,
  resolveColor,
} from '../../src/color/settings';
import type { LutTable } from '../../src/core/color/lut';

/** A table's color at a grid point (17 per axis, red fastest), in levels. */
const at = (lut: LutTable, r: number, g: number, b: number) => {
  const i = ((b * lut.size + g) * lut.size + r) * 3;
  return [lut.data[i], lut.data[i + 1], lut.data[i + 2]].map((v) =>
    Math.round(v * 255),
  );
};

describe('color settings', () => {
  test('kept settings read back only what is sound', () => {
    expect(colorSettingsOf(null)).toBeUndefined();
    expect(
      colorSettingsOf({
        cmyk: { dotGain: 99, blackGeneration: 'heavy', separation: 'x' },
        intent: 'absolute',
        proof: { paper: true, other: 1 },
      }),
    ).toEqual({
      cmyk: { dotGain: 40, blackGeneration: 'heavy' },
      intent: 'absolute',
      proof: { paper: true },
    });
    expect(resolveColor({ proof: { paper: true } }).proof).toEqual({
      paper: true,
      ink: true,
    });
  });

  test('a proof keeps printable colors and dulls what the press cannot make', () => {
    const lut = proofLut();
    const gray = at(lut, 16, 16, 16);
    for (const v of gray) expect(Math.abs(v - 128)).toBeLessThan(10);
    const blue = at(lut, 0, 0, 32);
    expect(blue[2]).toBeLessThan(230);
    // Simulating paper: white shows as the paper, darker than pure white.
    const paper = at(proofLut({ proof: { paper: true } }), 32, 32, 32);
    expect(Math.max(...paper)).toBeLessThan(250);
  });

  test('the gamut warning marks what does not print in gray', () => {
    expect(gamutDistance(undefined, 0, 0, 255)).toBeGreaterThan(GAMUT_LIMIT);
    expect(gamutDistance(undefined, 200, 160, 140)).toBeLessThan(GAMUT_LIMIT);
    const lut = gamutLut();
    expect(at(lut, 0, 0, 16)).toEqual([128, 128, 128]);
    expect(at(lut, 8, 8, 8)).toEqual([128, 128, 128]); // the gray itself
    expect(at(lut, 12, 10, 9)).toEqual([191, 159, 143]);
    // Floats, as every table is kept (RT-97).
    expect(lut.data).toBeInstanceOf(Float32Array);
  });

  test('a color has its ink, as the Info panel says it', () => {
    expect(cmykOf(undefined, 255, 255, 255)).toEqual([0, 0, 0, 0]);
    const black = cmykOf(undefined, 0, 0, 0) ?? [];
    expect(black[3]).toBeGreaterThan(70);
    expect(black.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(300);
    const [c, m, y] = cmykOf(undefined, 0, 160, 220) ?? [];
    expect(c).toBeGreaterThan(m);
    expect(c).toBeGreaterThan(y);
  });
});

describe('the grays a press holds dots for', () => {
  test('are those with the dots asked, on its paper', () => {
    const range = pressRange(undefined, { light: 3, dark: 97 });
    const most = (gray = 0) =>
      Math.max(...(cmykOf(undefined, gray, gray, gray) ?? []));
    expect(range?.white).toBeLessThan(255);
    expect(range?.white).toBeGreaterThan(240);
    expect(most(range?.white)).toBe(3);
    expect(most(range?.black)).toBeLessThanOrEqual(97);
    expect(pressRange(undefined, { light: 0, dark: 100 })).toEqual({
      black: 0,
      white: 255,
    });
    // More room asked, less of each.
    const less = pressRange(undefined, { light: 10, dark: 80 });
    expect(less?.white).toBeLessThan(range?.white ?? 0);
    expect(less?.black).toBeGreaterThan(range?.black ?? 255);
  });
});
