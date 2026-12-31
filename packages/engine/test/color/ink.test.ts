import { describe, expect, test } from 'vitest';
import { colorProfile } from '../../src/color/icc';
import { readIcc, writeIcc } from '../../src/color/icc-file';
import {
  CMYK_DEFAULT,
  type CmykSetup,
  cmykProfile,
  cmykSpec,
  cmykToLab,
  separate,
} from '../../src/color/ink';
import { srgbProfile } from '../../src/color/profiles';
import { colorTransform } from '../../src/color/transform';
import { labOf, labOfXyz } from '../../src/core/color/color-space';

const deltaE = (a: number[], b: number[]) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('Custom CMYK', () => {
  test('bare paper is the white, and cyan prints blue-green', () => {
    const paper = cmykToLab(CMYK_DEFAULT, [0, 0, 0, 0]);
    expect(deltaE(paper, [100, 0, 0])).toBeLessThan(0.01);
    const [L, a, b] = cmykToLab(CMYK_DEFAULT, [1, 0, 0, 0]);
    expect(L).toBeGreaterThan(50);
    expect(a).toBeLessThan(-25);
    expect(b).toBeLessThan(-40);
    const black = cmykToLab(CMYK_DEFAULT, [1, 1, 1, 1]);
    expect(black[0]).toBeLessThan(12);
  });

  test('separating a printable color prints that color again', () => {
    for (const ink of [
      [0.2, 0.4, 0.6, 0],
      [0.05, 0.3, 0.5, 0.1],
      [0.7, 0.1, 0.2, 0.3],
      [0.1, 0.1, 0.1, 0.5],
    ]) {
      const lab = cmykToLab(CMYK_DEFAULT, ink);
      const back = cmykToLab(CMYK_DEFAULT, separate(CMYK_DEFAULT, lab));
      expect(deltaE(back, lab)).toBeLessThan(1);
    }
  });

  test('black takes the gray as the setup says, inside the ink limits', () => {
    const gray = [40, 0, 0];
    const without: CmykSetup = { ...CMYK_DEFAULT, blackGeneration: 'none' };
    expect(separate(without, gray)[3]).toBe(0);
    const medium = separate(CMYK_DEFAULT, gray);
    const heavy = separate({ ...CMYK_DEFAULT, blackGeneration: 'heavy' }, gray);
    expect(medium[3]).toBeGreaterThan(0.2);
    expect(heavy[3]).toBeGreaterThan(medium[3]);
    // UCR keeps black out of a strong color that GCR puts it in.
    const red = [30, 30, 18];
    expect(separate(CMYK_DEFAULT, red)[3]).toBeGreaterThan(0);
    expect(separate({ ...CMYK_DEFAULT, separation: 'ucr' }, red)[3]).toBe(0);
    // The darkest black keeps to the limits.
    const limited: CmykSetup = {
      ...CMYK_DEFAULT,
      totalLimit: 260,
      blackLimit: 90,
    };
    const ink = separate(limited, [0, 0, 0]);
    expect(ink[3]).toBeLessThanOrEqual(0.9 + 1e-9);
    expect(ink.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(2.6 + 1e-6);
  });

  test('its profile takes sRGB colors to ink and back, and travels as a file', () => {
    const cmyk = cmykProfile();
    const there = colorTransform(srgbProfile(), cmyk, { intent: 'relative' });
    const back = colorTransform(cmyk, srgbProfile(), { intent: 'relative' });
    for (const rgb of [
      [200, 160, 140],
      [90, 120, 80],
      [128, 128, 128],
    ]) {
      const out = back(there(rgb.map((v) => v / 255))).map((v) => v * 255);
      expect(
        deltaE(labOf(out[0], out[1], out[2]), labOf(rgb[0], rgb[1], rgb[2])),
      ).toBeLessThan(3);
    }
    const read = colorProfile(readIcc(writeIcc(cmykSpec(CMYK_DEFAULT))));
    expect(read.spec.model).toBe('cmyk');
    const ink = [0.3, 0.5, 0.2, 0.1];
    expect(
      deltaE(
        labOfXyz(read.toPcs('relative')(ink)),
        labOfXyz(cmyk.toPcs('relative')(ink)),
      ),
    ).toBeLessThan(0.1);
  });

  test('bright sRGB blue is out of print gamut: there and back it moves', () => {
    const cmyk = cmykProfile();
    const there = colorTransform(srgbProfile(), cmyk, { intent: 'relative' });
    const back = colorTransform(cmyk, srgbProfile(), { intent: 'relative' });
    const out = back(there([0, 0, 1])).map((v) => v * 255);
    expect(
      deltaE(labOf(out[0], out[1], out[2]), labOf(0, 0, 255)),
    ).toBeGreaterThan(15);
  });
});
