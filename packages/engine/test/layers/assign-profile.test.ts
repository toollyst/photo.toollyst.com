import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { chunkBytes } from '../../src/codecs/apng';
import { spaceProfile, withIcc } from '../../src/codecs/icc-embed';
import { embeddedIcc, spaceOfProfile } from '../../src/codecs/icc-in';
import { readIcc } from '../../src/color/icc-file';
import {
  RGB_SPACE_IDS,
  rgbProfile,
  srgbProfile,
} from '../../src/color/profiles';
import { colorTransform } from '../../src/color/transform';
import {
  profileReading,
  readPixels,
  readRgb,
} from '../../src/layers/assign-profile/reading';
import {
  convertRgb,
  rgbConversion,
} from '../../src/layers/convert-profile/linear';

/** Every 17th level of each channel: 4,096 colors, the ends among them. */
const LEVELS = Array.from({ length: 16 }, (_, i) => i * 17);
const COLORS = LEVELS.flatMap((r) =>
  LEVELS.flatMap((g) => LEVELS.map((b) => [r, g, b])),
);
const pixelsOf = (colors: readonly number[][]) =>
  Uint8ClampedArray.from(colors.flatMap((color) => [...color, 200]));

describe('a file’s numbers taken for another space’s', () => {
  it('are the colors its profile has them be, to an 8-bit level', () => {
    const relative = { intent: 'relative', blackPoint: true } as const;
    for (const space of RGB_SPACE_IDS) {
      const profiles = colorTransform(
        rgbProfile(space),
        srgbProfile(),
        relative,
      );
      const pixels = pixelsOf(COLORS);
      const reading = profileReading(space, 'srgb');
      readPixels(pixels, reading);
      COLORS.forEach((color, i) => {
        const of = color.map((v) => v / 255);
        const want = profiles(of);
        const floats = readRgb(reading, of);
        for (let c = 0; c < 3; c++) {
          expect(Math.abs(pixels[4 * i + c] - 255 * want[c])).toBeLessThan(1);
          const seen = Math.min(1, Math.max(0, floats[c]));
          expect(Math.abs(255 * seen - pixels[4 * i + c])).toBeLessThan(0.55);
        }
        expect(pixels[4 * i + 3]).toBe(200);
      });
    }
  });

  it('are had back first where the file was opened by another profile', () => {
    // What was opened as Adobe RGB and is sRGB's: the file's own numbers.
    for (const was of ['adobe-rgb', 'prophoto-rgb'] as const) {
      const toFile = rgbConversion(was, 'relative');
      const reading = profileReading('srgb', was);
      for (const color of COLORS.slice(0, 400)) {
        const seen = color.map((v) => v / 255);
        const file = convertRgb(toFile, seen);
        readRgb(reading, seen).forEach((v, c) => {
          expect(v).toBeCloseTo(file[c], 6);
        });
      }
    }
    const same = pixelsOf(COLORS);
    readPixels(same, profileReading('display-p3', 'display-p3'));
    pixelsOf(COLORS).forEach((v, i) => {
      expect(Math.abs(same[i] - v)).toBeLessThanOrEqual(1);
    });
  });
});

describe('the profile a file says', () => {
  const png = Uint8Array.from(
    [
      Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
      chunkBytes('IHDR', new Uint8Array(13)),
      chunkBytes('IDAT', new Uint8Array(4)),
      chunkBytes('IEND', new Uint8Array(0)),
    ].flatMap((part) => [...part]),
  );
  // Its start, an Exif segment, and where the picture begins.
  const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 0xe1, 0, 4, 1, 2, 0xff, 0xda, 0);

  it('is read from a JPEG in as many pieces as it has, and from a PNG, and known', () => {
    for (const space of RGB_SPACE_IDS) {
      const embedded = spaceProfile(space);
      if (!embedded) continue;
      const { icc, name } = embedded;
      const inJpeg = embeddedIcc(withIcc(jpeg, 'image/jpeg', icc, name));
      expect(inJpeg).toEqual({ bytes: icc, deflated: false });
      const inPng = embeddedIcc(withIcc(png, 'image/png', icc, name));
      if (!inPng?.deflated) throw new Error('no profile');
      const bytes = new Uint8Array(inflateSync(inPng.bytes));
      expect(spaceOfProfile(readIcc(bytes))).toBe(space);
    }
    // Longer than one segment.
    const long = Uint8Array.from({ length: 150_000 }, (_, i) => i % 251);
    expect(embeddedIcc(withIcc(jpeg, 'image/jpeg', long))?.bytes).toEqual(long);
  });

  it('is none where it says none, and no space here where it is another', () => {
    expect(embeddedIcc(jpeg)).toBeNull();
    expect(embeddedIcc(png)).toBeNull();
    expect(embeddedIcc(new Uint8Array(20))).toBeNull();
    expect(spaceOfProfile({ ...srgbProfile().spec, shaper: undefined })).toBe(
      null,
    );
  });
});
