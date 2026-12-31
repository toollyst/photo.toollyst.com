import { describe, expect, test, vi } from 'vitest';
import { colorProfile, type ProfileSpec } from '../../src/color/icc';
import { readIcc, writeIcc } from '../../src/color/icc-file';
import { RGB_SPACES, rgbProfile, srgbProfile } from '../../src/color/profiles';
import {
  applyBakedRgb,
  bakeRgb,
  colorTransform,
} from '../../src/color/transform';
import { D50, labOf, labOfXyz } from '../../src/core/color/color-space';

const close = (a: number[], b: number[], digits = 3) => {
  for (const [i, v] of a.entries()) expect(v).toBeCloseTo(b[i], digits);
};

describe('RGB profiles', () => {
  test('sRGB white is D50 in the PCS, and its Lab is what labOf says', () => {
    const toPcs = srgbProfile().toPcs('relative');
    close(toPcs([1, 1, 1]), [...D50]);
    for (const rgb of [
      [255, 0, 0],
      [12, 200, 90],
      [128, 128, 128],
    ]) {
      const lab = labOfXyz(toPcs(rgb.map((v) => v / 255)));
      close(lab, labOf(rgb[0], rgb[1], rgb[2]), 0);
    }
  });

  test('sRGB to sRGB is the same color, and sRGB red sits inside Display P3', () => {
    const same = colorTransform(srgbProfile(), srgbProfile(), {
      intent: 'relative',
    });
    close(same([0.2, 0.5, 0.9]), [0.2, 0.5, 0.9]);
    const p3 = colorTransform(srgbProfile(), rgbProfile('display-p3'), {
      intent: 'relative',
    });
    // The published sRGB red in Display P3: (0.9175, 0.2003, 0.1386).
    close(p3([1, 0, 0]), [0.9175, 0.2003, 0.1386], 2);
  });

  test('a profile written and read back converts the same', () => {
    for (const spec of Object.values(RGB_SPACES) as ProfileSpec[]) {
      const bytes = writeIcc(spec);
      const read = readIcc(bytes);
      expect(read.name).toBe(spec.name);
      expect(read.model).toBe('rgb');
      const a = colorProfile(spec).toPcs('relative');
      const b = colorProfile(read).toPcs('relative');
      for (const rgb of [
        [0.1, 0.4, 0.8],
        [1, 1, 1],
        [0.5, 0.5, 0.5],
      ])
        close(b(rgb), a(rgb), 3);
    }
  });

  test('a profile is the same bytes whenever it is written', () => {
    const spec = RGB_SPACES['adobe-rgb'] as ProfileSpec;
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-10-25T23:59:59Z'));
      const before = writeIcc(spec);
      vi.setSystemTime(new Date('2026-10-26T01:10:26Z'));
      expect(writeIcc(spec)).toEqual(before);
    } finally {
      vi.useRealTimers();
    }
  });

  test('a baked table converts pictures as the profile does', () => {
    const toAdobe = colorTransform(srgbProfile(), rgbProfile('adobe-rgb'), {
      intent: 'relative',
    });
    const baked = bakeRgb(toAdobe, 3);
    const pixels = new Uint8ClampedArray([255, 0, 0, 255, 30, 140, 220, 128]);
    applyBakedRgb(pixels, baked);
    for (const [i, rgb] of [
      [0, [255, 0, 0]],
      [4, [30, 140, 220]],
    ] as const) {
      const want = toAdobe(rgb.map((v) => v / 255)).map((v) => v * 255);
      for (let c = 0; c < 3; c++)
        expect(Math.abs(pixels[i + c] - want[c])).toBeLessThanOrEqual(1);
    }
    expect(pixels[7]).toBe(128);
  });

  test('the header has its intent and white (D50) where the ICC puts them: Chrome ignores a profile without', () => {
    for (const spec of Object.values(RGB_SPACES)) {
      const header = new DataView(writeIcc(spec).buffer);
      expect(header.getUint32(64)).toBe(0);
      const white = [68, 72, 76].map((at) => header.getInt32(at) / 65536);
      for (const [i, want] of [0.9642, 1, 0.8249].entries())
        expect(Math.abs(white[i] - want)).toBeLessThan(0.001);
    }
  });

  test('what is not a profile is turned away in words', () => {
    expect(() => readIcc(new Uint8Array(200))).toThrow('not an ICC profile');
  });
});
