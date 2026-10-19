import { inflateSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { chunkBytes, pngChunks } from '../../src/codecs/apng';
import { withIcc } from '../../src/codecs/icc-embed';
import { writeIcc } from '../../src/color/icc-file';
import { RGB_SPACES } from '../../src/color/profiles';
import { convertRgbPixels } from '../../src/color/separation';

const icc = writeIcc(RGB_SPACES['adobe-rgb']);

/** A JPEG's APP2 ICC segments' profile, put back together. */
function jpegIcc(bytes: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  let at = 2;
  while (bytes[at] === 0xff && bytes[at + 1] >= 0xe0 && bytes[at + 1] <= 0xef) {
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    if (bytes[at + 1] === 0xe2)
      parts.push(bytes.slice(at + 18, at + 2 + length));
    at += 2 + length;
  }
  return Uint8Array.from(parts.flatMap((part) => [...part]));
}

describe('profiles in picture files', () => {
  test('a JPEG gets the profile after its JFIF header, an old one replaced', () => {
    const jfif = Uint8Array.of(
      0xff,
      0xe0,
      0,
      16,
      74,
      70,
      73,
      70,
      0,
      1,
      1,
      0,
      0,
      1,
      0,
      1,
      0,
      0,
    );
    const jpeg = Uint8Array.of(
      0xff,
      0xd8,
      ...jfif,
      0xff,
      0xdb,
      0,
      2,
      0xff,
      0xd9,
    );
    const once = withIcc(jpeg, 'image/jpeg', icc);
    expect([...once.subarray(2, 20)]).toEqual([...jfif]);
    expect(once[20]).toBe(0xff);
    expect(once[21]).toBe(0xe2);
    expect(jpegIcc(once)).toEqual(icc);
    const twice = withIcc(once, 'image/jpeg', icc);
    expect(twice.length).toBe(once.length);
    expect([...twice.subarray(-6)]).toEqual([0xff, 0xdb, 0, 2, 0xff, 0xd9]);
  });

  test('a PNG gets an iCCP chunk before its pixels, sRGB dropped', () => {
    const header = new Uint8Array(13);
    const png = Uint8Array.from([
      137,
      80,
      78,
      71,
      13,
      10,
      26,
      10,
      ...chunkBytes('IHDR', header),
      ...chunkBytes('sRGB', Uint8Array.of(0)),
      ...chunkBytes('IDAT', Uint8Array.of(1, 2, 3)),
      ...chunkBytes('IEND', new Uint8Array()),
    ]);
    const tagged = withIcc(png, 'image/png', icc, 'Adobe RGB (1998)');
    const chunks = pngChunks(tagged);
    expect(chunks.map((c) => c.type)).toEqual(['IHDR', 'iCCP', 'IDAT', 'IEND']);
    const data = chunks[1].data;
    const zero = data.indexOf(0);
    expect(new TextDecoder().decode(data.subarray(0, zero))).toBe(
      'Adobe RGB (1998)',
    );
    expect(new Uint8Array(inflateSync(data.subarray(zero + 2)))).toEqual(icc);
  });

  test('sRGB red is (219, 0, 0) in Adobe RGB; white stays white', () => {
    const pixels = new Uint8ClampedArray([255, 0, 0, 255, 255, 255, 255, 40]);
    convertRgbPixels(pixels, 'adobe-rgb', {
      intent: 'relative',
      blackPoint: true,
    });
    expect(Math.abs(pixels[0] - 219)).toBeLessThanOrEqual(1);
    expect(pixels[1]).toBeLessThanOrEqual(2);
    expect(pixels[2]).toBeLessThanOrEqual(2);
    expect([...pixels.subarray(4)]).toEqual([255, 255, 255, 40]);
  });
});
