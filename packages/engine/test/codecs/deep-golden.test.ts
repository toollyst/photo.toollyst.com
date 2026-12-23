import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { type DeepFile, encodeDeepFile } from '../../src/codecs/deep-file';
import { inflateAtMost } from '../../src/codecs/deflate';
import type { FloatPicture } from '../../src/codecs/float-picture';
import { decodeOpened, openedKindOf } from '../../src/codecs/opened-file';
import { pngBits } from '../../src/codecs/picture-size';
import { decodePngFloat } from '../../src/codecs/png-float';
import { encodeCmykTiff, encodeTiff } from '../../src/codecs/tiff';

/*
 * Deep files hold what they held before they were written a band at a time
 * (E-06): the samples our decoders read, bit for bit, the size, the bits
 * and the profile, as fingerprints taken from the writers that held the
 * whole picture. The compressed bytes are not compared: another zlib may
 * make others. The 8-bit and CMYK TIFFs (our own LZW) are the same bytes.
 */

const FILES: DeepFile[] = [
  { type: 'image/png', bits: 16 },
  { type: 'image/tiff', bits: 16 },
  { type: 'image/tiff', bits: 32 },
  { type: 'image/x-exr', bits: 16 },
  { type: 'image/x-exr', bits: 32 },
];

/** Whole numbers only until the last step, so every machine makes the same floats. */
function picture(
  width: number,
  height: number,
  kind: 'opaque' | 'clear' | 'past',
): FloatPicture {
  const data = new Float32Array(width * height * 4);
  let seed = 7;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    const v = (seed >>> 16) / 65536;
    if (i % 4 === 3) data[i] = kind === 'clear' ? v : 1;
    else data[i] = kind === 'past' ? v * 4 - 1 : v;
  }
  return { width, height, data };
}

const sha = (...parts: Uint8Array[]) => {
  const hash = createHash('sha256');
  for (const part of parts) hash.update(part);
  return hash.digest('hex').slice(0, 12);
};

const CASES = [
  ['opaque', picture(130, 517, 'opaque'), 'srgb'],
  ['see-through, in Adobe RGB', picture(130, 517, 'clear'), 'adobe-rgb'],
  ['past 0–1, in ProPhoto', picture(33, 100, 'past'), 'prophoto-rgb'],
  ['one pixel', picture(1, 1, 'clear'), 'srgb'],
] as const;

/** By case, a fingerprint a file, in `FILES`' order. */
const GOLDEN: Record<string, string[]> = {
  opaque: [
    '6c5332d88a7b',
    '6c5332d88a7b',
    'abf0504e1b29',
    '20ddc1393a06',
    '04421426e780',
  ],
  'see-through, in Adobe RGB': [
    '0312a19b7b70',
    '0312a19b7b70',
    '16b490a9b937',
    '267ec20eebff',
    'fe711ec9185e',
  ],
  'past 0–1, in ProPhoto': [
    '35e1c6732d88',
    '35e1c6732d88',
    'af17e560ffce',
    'ae566673a1c3',
    '90f4e0493fe8',
  ],
  'one pixel': [
    '91cc77696f60',
    '91cc77696f60',
    'ff5784529de4',
    'e04d7a936bb9',
    '1cbc60676d38',
  ],
};

describe('deep files hold what they held', () => {
  for (const [name, source, space] of CASES) {
    it(name, async () => {
      const made: string[] = [];
      for (const file of FILES) {
        const { blob } = await encodeDeepFile(source, file, undefined, space, {
          band: 130 * 16 * 40,
          part: 5000,
        });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const inflate = async (piece: Uint8Array, most?: number) =>
          inflateAtMost(piece, most ?? 1 << 24);
        const read = openedKindOf(bytes)
          ? await decodeOpened(bytes, inflate)
          : await decodePngFloat(bytes, inflate);
        expect([read.width, read.height]).toEqual([
          source.width,
          source.height,
        ]);
        expect(read.bits ?? pngBits(bytes)).toBe(file.bits);
        made.push(
          sha(
            new Uint8Array(read.data.buffer),
            read.profile ?? new Uint8Array(),
          ),
        );
      }
      expect(made).toEqual(GOLDEN[name]);
    });
  }

  it('the 8-bit and CMYK TIFFs, byte for byte', () => {
    const size = { width: 90, height: 70 };
    const bytes = Uint8ClampedArray.from(
      { length: 90 * 70 * 4 },
      (_, i) => (i * 7 + (i >> 5)) % 256,
    );
    const opaque = bytes.map((v, i) => (i % 4 === 3 ? 255 : v));
    const icc = Uint8Array.from({ length: 101 }, (_, i) => i);
    const ink = new Uint8Array(opaque);
    const alpha = Uint8Array.from({ length: 90 * 70 }, (_, i) => i % 256);
    expect([
      sha(encodeTiff({ ...size, data: bytes }, 72)),
      sha(encodeTiff({ ...size, data: opaque }, 300, icc)),
      sha(encodeCmykTiff({ ...size, ink }, 300, icc)),
      sha(encodeCmykTiff({ ...size, ink, alpha }, 300, icc)),
    ]).toEqual([
      '2894b3cd96bf',
      'b653eb221dcb',
      'd1b4940f764f',
      '7323bd5bc068',
    ]);
  });
});
