import { describe, expect, it } from 'vitest';

import { encodeDeepFile } from '../../src/codecs/deep-file';
import { inflateAtMost } from '../../src/codecs/deflate';
import { densityOf, withDensity } from '../../src/codecs/density';
import type { FloatPicture } from '../../src/codecs/float-picture';
import { decodeOpened, openedKindOf } from '../../src/codecs/opened-file';
import { decodePngFloat } from '../../src/codecs/png-float';
import {
  decodeTiffFloat,
  encodeDeepTiff,
  tiffDirectory,
} from '../../src/codecs/tiff';
import {
  CLASSIC_MOST,
  LONG,
  type TiffEntry,
  tiffEnds,
} from '../../src/codecs/tiff-file';

/*
 * A TIFF past what a classic one holds is a BigTIFF (E-06), past by even a
 * byte and never before; read by our own readers with the strips beyond 4
 * GiB where they are; and the resolution set in a file without its pixels
 * being read.
 */

const STRIPS = { offsets: 273, counts: 279 };

/** The entries a strip TIFF has that grow with it, and one odd value past an entry. */
const entriesFor =
  (counts: number[]) =>
  (offsets: number[], type: number): TiffEntry[] => [
    { tag: 256, type: LONG, values: [7] },
    { tag: STRIPS.offsets, type, values: offsets },
    { tag: STRIPS.counts, type, values: counts },
    { tag: 34675, type: 7, values: new Uint8Array(501) },
  ];

/** A file of these ends, its strips not there: reading them throws. */
function readerOf(ends: ReturnType<typeof tiffEnds>, counts: number[]) {
  const last = ends.offsets.length - 1;
  const end = ends.offsets[last] + counts[last];
  const at = end + (end % 2);
  return (from: number, length: number) => {
    const [bytes, start] =
      from < ends.head.length ? [ends.head, 0] : [ends.directory, at];
    return new DataView(bytes.buffer, from - start, length);
  };
}

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

function picture(width: number, height: number, alpha = 1): FloatPicture {
  const data = new Float32Array(width * height * 4).map((_, i) =>
    i % 4 === 3 ? alpha : (Math.imul(i, 2654435761) >>> 16) / 50_000 - 0.2,
  );
  return { width, height, data };
}

describe('a TIFF past 4 GiB', () => {
  it('is a BigTIFF when it is a byte more than a classic one holds', () => {
    const size = (counts: number[]) => {
      const ends = tiffEnds(counts, entriesFor(counts));
      const last = ends.offsets[counts.length - 1] + (counts.at(-1) ?? 0);
      return {
        big: ends.big,
        bytes: last + (last % 2) + ends.directory.length,
      };
    };
    const ends = 8 + tiffEnds([2, 2], entriesFor([2, 2])).directory.length;
    // The most that fits: strips lie at even places, so a file is even.
    const first = 2 ** 31;
    const fits = CLASSIC_MOST - 1 - ends - first;
    expect(size([first, fits])).toEqual({
      big: false,
      bytes: CLASSIC_MOST - 1,
    });
    expect(size([first, fits - 1])).toEqual({
      big: false,
      bytes: CLASSIC_MOST - 1,
    });
    expect(size([first, fits + 1]).big).toBe(true);
  });

  it('says where the strips past 4 GiB are, and our reader finds them', () => {
    const counts = [3_000_000_001, 3_000_000_000, 5_000_000_000, 12];
    const ends = tiffEnds(counts, entriesFor(counts));
    expect(ends.big).toBe(true);
    expect(ends.offsets).toEqual([
      16, 3_000_000_018, 6_000_000_018, 11_000_000_018,
    ]);
    const { tags } = tiffDirectory(readerOf(ends, counts));
    expect(tags.get(STRIPS.offsets)?.values).toEqual(ends.offsets);
    expect(tags.get(STRIPS.counts)?.values).toEqual(counts);
    expect(tags.get(256)?.values).toEqual([7]);
    expect(tags.get(34675)?.values).toHaveLength(501);
  });
});

describe('a small BigTIFF', () => {
  for (const bits of [16, 32] as const) {
    for (const alpha of [1, 0.5]) {
      it(`opens as the classic one does: ${bits} bits, alpha ${alpha}`, async () => {
        const source = picture(61, 47, alpha);
        const classic = await encodeDeepTiff(source, { bits });
        const big = await encodeDeepTiff(source, { bits, big: true });
        expect([classic.bigTiff, big.bigTiff]).toEqual([false, true]);
        const bytes = await bytesOf(big.blob);
        expect([bytes[2], openedKindOf(bytes)]).toEqual([43, 'tiff']);
        const read = await decodeOpened(bytes, async (piece, most) =>
          inflateAtMost(piece, most ?? 0),
        );
        expect(read).toEqual(
          await decodeTiffFloat(await bytesOf(classic.blob)),
        );
        // Its resolution set, the pixels as they were.
        expect(densityOf(bytes)).toBe(72);
        const set = await bytesOf(await withDensity(big.blob, 300));
        expect(set.length).toBe(bytes.length);
        expect(densityOf(set)).toBe(300);
        expect((await decodeTiffFloat(set)).data).toEqual(read.data);
      });
    }
  }
});

/** A Blob that counts the bytes read of it. */
function counting(blob: Blob) {
  const read = { bytes: 0 };
  const wrap = (part: Blob): Blob =>
    new Proxy(part, {
      get(target, key) {
        const value = Reflect.get(target, key, target);
        if (key === 'slice') {
          return (...args: [number, number, string]) =>
            wrap(target.slice(...args));
        }
        if (key === 'arrayBuffer') {
          return () => {
            read.bytes += target.size;
            return target.arrayBuffer();
          };
        }
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  return { file: wrap(blob), read };
}

describe('the resolution of a deep file', () => {
  it('is set without its pixels being read, an OpenEXR not at all', async () => {
    const source = picture(300, 400);
    const made = async (type: string, bits: number) =>
      (await encodeDeepFile(source, { type, bits } as never)).blob;
    // A slice of a stand-in is no Blob to build a file of: only what is
    // read is looked at, the building left to the test of a real one.
    const RealBlob = Blob;
    for (const [type, bits, most] of [
      ['image/png', 16, 200],
      ['image/tiff', 16, 600],
      ['image/tiff', 32, 600],
      ['image/x-exr', 16, 0],
      ['image/x-exr', 32, 0],
    ] as const) {
      const blob = await made(type, bits);
      const { file, read } = counting(blob);
      globalThis.Blob = class extends RealBlob {
        constructor(_parts?: BlobPart[], options?: BlobPropertyBag) {
          super([], options);
        }
      };
      try {
        await withDensity(file, 300);
      } finally {
        globalThis.Blob = RealBlob;
      }
      expect(read.bytes).toBeLessThanOrEqual(most);
      if (most) expect(read.bytes).toBeGreaterThan(0);
      expect(blob.size).toBeGreaterThan(20_000);
      if (type === 'image/x-exr') continue;
      const set = await bytesOf(await withDensity(blob, 240));
      expect(densityOf(set)).toBeCloseTo(240, 0);
      const before = await bytesOf(blob);
      const decode = type === 'image/png' ? decodePngFloat : decodeTiffFloat;
      expect((await decode(set)).data).toEqual((await decode(before)).data);
    }
  });
});
