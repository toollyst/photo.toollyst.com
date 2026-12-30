import { describe, expect, test } from 'vitest';

import { readIcc, writeIcc } from '../../src/color/icc-file';
import { CMYK_DEFAULT, cmykSpec } from '../../src/color/ink';
import {
  knowPress,
  knowsPress,
  pressAsset,
  pressBytes,
} from '../../src/color/press';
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
  test('keeps its tables as they are, to the last bit, named by what they hold', async () => {
    const { press, blob } = pressAsset(pressFile);
    expect(press).toMatchObject({ name: 'Newsprint', model: 'cmyk' });
    expect(press.asset).toMatch(/^press-[0-9a-f]{16}$/);
    expect(pressAsset(pressFile).press).toEqual(press);
    const kept = new Uint8Array(await blob.arrayBuffer());
    expect(pressBytes(press)).toEqual(kept);
    expect(readIcc(kept).tables).toEqual(readIcc(pressFile).tables);
    // Kept once more, it is the same again.
    expect(pressAsset(kept).press).toEqual(press);
  });

  test('converts with nothing in its place until its tables are here', () => {
    const own = {
      press: {
        name: 'Elsewhere',
        model: 'cmyk' as const,
        asset: 'press-0000000000000000',
      },
    };
    expect(knowsPress(own.press)).toBe(false);
    expect(() => cmykOf(own, 200, 40, 30)).toThrow('isn’t here yet');
    knowPress(own.press.asset, pressFile);
    expect(knowsPress(own.press)).toBe(true);
    expect(cmykOf(own, 200, 40, 30)).toEqual(
      cmykOf({ press: pressAsset(pressFile).press }, 200, 40, 30),
    );
  });

  test('one kept as base64, from before, still converts', () => {
    let text = '';
    for (const byte of pressFile) text += String.fromCharCode(byte);
    const older = { press: { name: 'Newsprint', icc: btoa(text) } };
    expect(colorSettingsOf(older)).toEqual(older);
    expect(cmykOf(older, 200, 40, 30)).toEqual(
      cmykOf({ press: pressAsset(pressFile).press }, 200, 40, 30),
    );
  });

  test('separates and proofs as the profile does', () => {
    const own = { press: pressAsset(pressFile).press };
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
    const own = { press: pressAsset(inkjetFile).press };
    expect(pressAsset(inkjetFile).press.model).toBe('rgb');
    expect(cmykOf(own, 200, 40, 30)).toBeNull();
    expect(() =>
      separatePixels(new Uint8ClampedArray([0, 0, 0, 255]), own),
    ).toThrow('RGB printer');
    // Adobe RGB holds sRGB's green; the default press does not.
    expect(gamutDistance(own, 0, 255, 0)).toBeLessThan(4);
    expect(gamutDistance(undefined, 0, 255, 0)).toBeGreaterThan(4);
  });

  test('is kept in the settings, and a file that isn’t one says so', () => {
    const press = pressAsset(pressFile).press;
    expect(colorSettingsOf({ press })).toEqual({ press });
    expect(colorSettingsOf({ press: { ...press, name: 1 } })).toBeUndefined();
    expect(() => pressAsset(new Uint8Array(200))).toThrow(
      'This is not an ICC profile.',
    );
    const gray = writeIcc({
      ...rgbProfile('srgb').spec,
      model: 'gray',
      shaper: { curves: [{ kind: 'gamma', gamma: 2.2 }] },
    });
    expect(() => pressAsset(gray)).toThrow('RGB or CMYK');
  });
});
