import { describe, expect, it } from 'vitest';

import { avifHeadLength, avifSaying } from '../../src/codecs/avif-file';
import { heifInfoOf } from '../../src/codecs/heif-file';
import { writeIcc } from '../../src/color/icc-file';
import { RGB_SPACES } from '../../src/color/profiles';
import { heifTestFile } from '../../testing/heif';

/*
 * What a finished AVIF says, put in its boxes: read back here apart from
 * the writer (every item by its place in the file), the coded picture the
 * same bytes where its place says it is.
 */

const CODED = Uint8Array.from({ length: 37 }, (_, i) => (i * 7) & 255);
const PLAIN = heifTestFile({
  codec: 'av1',
  bits: 8,
  pixi: 8,
  cicp: [2, 2, 6],
  coded: CODED,
});

const ascii = (text: string) =>
  Uint8Array.from(text, (char) => char.charCodeAt(0));

/** Each item's kind and bytes, found by the file's own boxes. */
function itemsOf(file: Uint8Array) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const name = (at: number) =>
    String.fromCharCode(...file.subarray(at, at + 4));
  const inside = (from: number, to: number) => {
    const found = new Map<string, [number, number]>();
    for (let at = from; at < to; at += view.getUint32(at)) {
      found.set(name(at + 4), [at + 8, at + view.getUint32(at)]);
    }
    return found;
  };
  const top = inside(0, file.length);
  const [start, end] = top.get('meta') ?? [0, 0];
  const meta = inside(start + 4, end);
  const kinds = new Map<number, string>();
  const [info, infoEnd] = meta.get('iinf') ?? [0, 0];
  let entries = 0;
  for (let at = info + 6; at < infoEnd; at += view.getUint32(at), entries++) {
    kinds.set(view.getUint16(at + 12), name(at + 16));
  }
  expect(view.getUint16(info + 4)).toBe(entries);
  const items: Record<string, Uint8Array> = {};
  const [places] = meta.get('iloc') ?? [0];
  for (let k = 0; k < view.getUint16(places + 6); k++) {
    const at = places + 8 + k * 14;
    const from = view.getUint32(at + 6);
    items[kinds.get(view.getUint16(at)) ?? '?'] = file.slice(
      from,
      from + view.getUint32(at + 10),
    );
  }
  const refs: [string, number, number][] = [];
  const [references, referencesEnd] = meta.get('iref') ?? [0, 0];
  for (let at = references + 4; at < referencesEnd; at += view.getUint32(at)) {
    refs.push([name(at + 4), view.getUint16(at + 8), view.getUint16(at + 12)]);
  }
  return { items, refs };
}

const saying = (
  file: Uint8Array,
  said: Parameters<typeof avifSaying>[2],
): Uint8Array => {
  const length = avifHeadLength(file.subarray(0, 64));
  const { head, tail } = avifSaying(
    file.subarray(0, length),
    file.length,
    said,
  );
  return Uint8Array.from([...head, ...file.subarray(length), ...tail]);
};

describe('what an AVIF says besides its picture', () => {
  it('is its space: sRGB named, another by its profile beside', () => {
    const srgb = saying(PLAIN, { icc: null });
    expect(heifInfoOf(srgb)).toMatchObject({
      codec: 'av1',
      bits: 8,
      cicp: { primaries: 1, transfer: 13, matrix: 6, fullRange: true },
    });
    expect(heifInfoOf(srgb)?.icc).toBeUndefined();
    expect(itemsOf(srgb).items).toEqual({ av01: CODED });

    const icc = writeIcc(RGB_SPACES['display-p3']);
    const wide = saying(PLAIN, { icc });
    expect(heifInfoOf(wide)?.icc).toEqual(icc);
    expect(itemsOf(wide).items).toEqual({ av01: CODED });
  });

  it('is its EXIF and XMP, each told to be about the picture', () => {
    const exif = ascii('II*\0 how it was taken');
    const xmp = ascii('<x:xmpmeta/>');
    const file = saying(saying(PLAIN, { icc: null }), { exif, xmp });
    const { items, refs } = itemsOf(file);
    expect(items).toEqual({
      av01: CODED,
      Exif: Uint8Array.from([0, 0, 0, 0, ...exif]),
      mime: xmp,
    });
    expect(refs).toEqual([
      ['cdsc', 2, 1],
      ['cdsc', 3, 1],
    ]);
    // The space said before stays.
    expect(heifInfoOf(file)?.cicp?.primaries).toBe(1);
    // One alone goes the same way.
    expect(Object.keys(itemsOf(saying(PLAIN, { xmp })).items)).toEqual([
      'av01',
      'mime',
    ]);
  });

  it('leaves alone what is no AVIF, and says so of one it can’t read', () => {
    expect(avifHeadLength(ascii('RIFF....WEBPVP8 '))).toBe(0);
    const length = avifHeadLength(PLAIN);
    const broken = PLAIN.slice(0, length);
    broken[broken.length - 20] = 0xff;
    broken.fill(0, 40, 60);
    expect(() => avifSaying(broken, PLAIN.length, { icc: null })).toThrow();
  });
});
