import { deflateSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { chunkBytes, pngChunks } from '../../src/codecs/apng';
import { densityOf, withDensity } from '../../src/codecs/density';
import {
  decodeTiffFloat,
  encodeDeepTiff,
  encodeTiff,
} from '../../src/codecs/tiff';

/** A 1 × 1 PNG, made here. */
function png(): Uint8Array<ArrayBuffer> {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, 1);
  header.set([8, 6, 0, 0, 0], 8);
  const parts = [
    Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunkBytes('IHDR', header),
    chunkBytes(
      'IDAT',
      new Uint8Array(deflateSync(Uint8Array.of(0, 1, 2, 3, 4))),
    ),
    chunkBytes('IEND', new Uint8Array()),
  ];
  return Uint8Array.from(parts.flatMap((part) => [...part]));
}

/** The start of a JPEG: its start, a JFIF header at 72 dpi, and an end. */
const JFIF = Uint8Array.of(
  0xff,
  0xd8,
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
  0xff,
  0xd9,
);

describe('resolution in a file', () => {
  it('sets a PNG’s pHYs before its pixels, once', () => {
    const file = withDensity(png(), 'image/png', 300);
    expect(densityOf(file)).toBeCloseTo(300, 0);
    expect(pngChunks(file).map((chunk) => chunk.type)).toEqual([
      'IHDR',
      'pHYs',
      'IDAT',
      'IEND',
    ]);
    const again = withDensity(file, 'image/png', 72);
    expect(densityOf(again)).toBeCloseTo(72, 0);
    expect(pngChunks(again).filter((c) => c.type === 'pHYs')).toHaveLength(1);
    expect(densityOf(png())).toBe(null);
  });

  it('sets a JPEG’s JFIF density, or puts a JFIF header in', () => {
    expect(densityOf(JFIF)).toBe(null);
    const set = withDensity(JFIF, 'image/jpeg', 300);
    expect(set.length).toBe(JFIF.length);
    expect(densityOf(set)).toBe(300);
    const bare = Uint8Array.of(0xff, 0xd8, 0xff, 0xdb, 0, 2, 0xff, 0xd9);
    const added = withDensity(bare, 'image/jpeg', 240);
    expect(densityOf(added)).toBe(240);
    expect([...added.subarray(20)]).toEqual([...bare.subarray(2)]);
  });

  it('sets a TIFF’s resolution in place, at 8, 16 and 32 bits, its pixels as they were', async () => {
    const data = new Float32Array(5 * 3 * 4).map((_, i) => (i % 7) / 6);
    const picture = { width: 5, height: 3, data };
    const files: Uint8Array<ArrayBuffer>[] = [
      encodeTiff(
        {
          width: 5,
          height: 3,
          data: Uint8ClampedArray.from(data, (v) => v * 255),
        },
        72,
      ) as Uint8Array<ArrayBuffer>,
      (await encodeDeepTiff(picture, { bits: 16 })) as Uint8Array<ArrayBuffer>,
      (await encodeDeepTiff(picture, { bits: 32 })) as Uint8Array<ArrayBuffer>,
    ];
    for (const file of files) {
      expect(densityOf(file)).toBe(72);
      const set = withDensity(file, 'image/tiff', 300);
      expect(set.length).toBe(file.length);
      expect(densityOf(set)).toBe(300);
      expect(densityOf(withDensity(file, 'image/tiff', 241.5))).toBe(241.5);
      // Only the resolution's numbers differ; the samples read the same.
      expect((await decodeTiffFloat(set)).data).toEqual(
        (await decodeTiffFloat(file)).data,
      );
      expect(densityOf(file)).toBe(72);
    }
  });

  it('leaves other files and no resolution as they are', () => {
    const file = png();
    expect(withDensity(file, 'image/webp', 300)).toBe(file);
    expect(withDensity(file, 'image/png', 0)).toBe(file);
  });
});
