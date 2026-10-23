import { describe, expect, test } from 'vitest';

import { writeIcc } from '../../src/color/icc-file';
import { CMYK_DEFAULT, cmykSpec } from '../../src/color/ink';
import { compactPress, pressProfileOf } from '../../src/color/press';
import { rgbProfile } from '../../src/color/profiles';
import { separatePixels } from '../../src/color/separation';
import {
  cmykOf,
  colorSettingsOf,
  gamutDistance,
  proofLut,
  resolveColor,
} from '../../src/color/settings';

// A press's own profile as a printer would hand it over: here a Custom
// CMYK setup unlike the default, written as an ICC file.
const setup = {
  ...CMYK_DEFAULT,
  dotGain: 30,
  separation: 'ucr' as const,
  totalLimit: 260,
};
const pressFile = writeIcc({ ...cmykSpec(setup), name: 'Newsprint' });

// An inkjet's RGB profile: a wide RGB space as an output profile.
const inkjetFile = writeIcc({
  ...rgbProfile('adobe-rgb').spec,
  deviceClass: 'prtr',
  name: 'Glossy paper',
});

const COLORS = [
  [255, 255, 255],
  [0, 0, 0],
  [200, 40, 30],
  [30, 140, 220],
  [120, 120, 120],
  [250, 220, 60],
];

describe('a printer’s own profile', () => {
  test('is kept as a small profile of our own, not the file', () => {
    const spec = compactPress(pressFile);
    expect(spec).toMatchObject({
      name: 'Newsprint',
      model: 'cmyk',
      deviceClass: 'prtr',
      pcs: 'Lab',
    });
    const kept = pressProfileOf(pressFile);
    expect(kept.name).toBe('Newsprint');
    // A few hundred kilobytes at most, as base64.
    expect(kept.icc.length).toBeLessThan(400_000);
  });

  test('separates and proofs as the profile does', () => {
    const own = { press: pressProfileOf(pressFile) };
    const same = { cmyk: setup };
    for (const [r, g, b] of COLORS) {
      const ink = cmykOf(own, r, g, b) ?? [];
      const want = cmykOf(same, r, g, b) ?? [];
      for (let c = 0; c < 4; c++) {
        expect(Math.abs(ink[c] - want[c])).toBeLessThanOrEqual(3);
      }
    }
    const a = proofLut(own);
    const b = proofLut(same);
    let worst = 0;
    // In levels of 255, the tables in floats (RT-97).
    for (let i = 0; i < a.data.length; i++)
      worst = Math.max(worst, Math.abs(a.data[i] - b.data[i]) * 255);
    expect(worst).toBeLessThanOrEqual(4);
    // Unlike the default press.
    expect(cmykOf(own, 0, 0, 0)).not.toEqual(cmykOf(undefined, 0, 0, 0));
    expect(resolveColor(own).press).toBe('Newsprint');
    const { ink } = separatePixels(
      new Uint8ClampedArray([200, 40, 30, 255]),
      own,
    );
    expect(ink[0] + ink[1] + ink[2] + ink[3]).toBeGreaterThan(0);
  });

  test('an RGB printer proofs and warns, but prints no inks', () => {
    const own = { press: pressProfileOf(inkjetFile) };
    expect(compactPress(inkjetFile).model).toBe('rgb');
    expect(cmykOf(own, 200, 40, 30)).toBeNull();
    expect(() =>
      separatePixels(new Uint8ClampedArray([0, 0, 0, 255]), own),
    ).toThrow('RGB printer');
    // Adobe RGB holds sRGB's green; the default press does not.
    expect(gamutDistance(own, 0, 255, 0)).toBeLessThan(4);
    expect(gamutDistance(undefined, 0, 255, 0)).toBeGreaterThan(4);
  });

  test('is kept in the settings, and a file that isn’t one says so', () => {
    const press = pressProfileOf(pressFile);
    expect(colorSettingsOf({ press })).toEqual({ press });
    expect(
      colorSettingsOf({ press: { name: 1, icc: press.icc } }),
    ).toBeUndefined();
    expect(() => compactPress(new Uint8Array(200))).toThrow(
      'This is not an ICC profile.',
    );
    const gray = writeIcc({
      ...rgbProfile('srgb').spec,
      model: 'gray',
      shaper: { curves: [{ kind: 'gamma', gamma: 2.2 }] },
    });
    expect(() => compactPress(gray)).toThrow('RGB or CMYK');
  });
});
