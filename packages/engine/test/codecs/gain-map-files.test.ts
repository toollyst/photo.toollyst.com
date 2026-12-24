import { describe, expect, it } from 'vitest';

import { avifWithXmp } from '../../src/codecs/avif-xmp';
import { withDensity } from '../../src/codecs/density';
import {
  type GainMapNumbers,
  gainMapXmp,
  isoMetadata,
} from '../../src/codecs/gain-map';
import {
  avifGainMap,
  avifWithColors,
  gainMapAvif,
} from '../../src/codecs/gain-map-avif';
import {
  gainMapJpeg,
  ISO_MARK,
  jpegGainMap,
  jpegHead,
  jpegOrientation,
  XMP_MARK,
} from '../../src/codecs/gain-map-jpeg';
import { heifInfoOf } from '../../src/codecs/heif-file';
import { heifItemsOf } from '../../src/codecs/heif-items';
import {
  joined,
  jpegSegment,
  jpegSpliced,
  latin1,
  mpfOf,
} from '../../src/codecs/jpeg-segments';

/*
 * The files a gain map is kept in: a JPEG after a JPEG, and an AVIF's
 * hidden picture. Pictures here are a few bytes standing for one: what is
 * tested is what is said of them and where they are.
 */

const numbers: GainMapNumbers = {
  baseHeadroom: 0,
  alternateHeadroom: 2,
  min: [0, 0, 0],
  max: [2, 2, 2],
  gamma: [1, 1, 1],
  baseOffset: [0, 0, 0],
  alternateOffset: [0, 0, 0],
  baseColors: true,
};
const hdrFront = { ...numbers, baseHeadroom: 2, alternateHeadroom: 0 };

const JFIF = jpegSegment(0xe0, latin1('JFIF\0'), new Uint8Array(9));
/** A JPEG whose picture is `size` bytes of `fill`. */
const jpeg = (fill: number, size: number, ...segments: Uint8Array[]) =>
  joined([
    Uint8Array.of(0xff, 0xd8),
    ...segments,
    jpegSegment(0xdb, new Uint8Array(65)),
    Uint8Array.of(0xff, 0xda, 0, 2),
    new Uint8Array(size).fill(fill),
    Uint8Array.of(0xff, 0xd9),
  ]);
const file = (bytes: Uint8Array) =>
  new Blob([bytes as BlobPart], { type: 'image/jpeg' });
/** The picture bytes of a gain map found. */
const fillOf = async (found: { gain: Blob } | null) => {
  const bytes = new Uint8Array((await found?.gain.arrayBuffer()) ?? []);
  expect([...bytes.subarray(0, 2)]).toEqual([0xff, 0xd8]);
  expect([...bytes.subarray(-2)]).toEqual([0xff, 0xd9]);
  return bytes.at(-3);
};

describe('a JPEG with a gain map', () => {
  const made = gainMapJpeg(jpeg(1, 5000, JFIF), jpeg(7, 900, JFIF), numbers);

  it('is found by its place, with its numbers, and the first picture is as it was', async () => {
    const found = await jpegGainMap(file(made));
    expect(found?.numbers).toEqual(numbers);
    expect(await fillOf(found)).toBe(7);
    // JFIF first, as readers of old want it.
    expect([...made.subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe0]);
    const mpf = mpfOf(made);
    const [first, second] = mpf?.entries ?? [];
    expect(first.size + second.size).toBe(made.length);
    expect((mpf?.origin ?? 0) + second.place).toBe(first.size);
  });

  it('is found by ISO’s marks alone and by Ultra HDR’s alone', async () => {
    const iso = isoMetadata(numbers);
    const second = (mark: Uint8Array) => jpeg(9, 300, mark);
    const isoGain = second(jpegSegment(0xe2, latin1(ISO_MARK), iso));
    const bare = (gain: Uint8Array) => {
      // Ours, its first picture's marks taken and the other put after it.
      const front = gainMapJpeg(jpeg(1, 400), gain, numbers);
      return front;
    };
    // A gain map that says its own numbers twice is read by the first said (ISO).
    const twice = { ...numbers, max: [1, 1, 1] } as GainMapNumbers;
    const both = joined([
      isoGain.subarray(0, 2),
      jpegSegment(
        0xe1,
        latin1(XMP_MARK),
        new TextEncoder().encode(gainMapXmp(twice)),
      ),
      isoGain.subarray(2),
    ]);
    expect((await jpegGainMap(file(bare(both))))?.numbers.max).toEqual(
      numbers.max,
    );
    // XMP only, no MPF: found from the end by the length its list says.
    const xmpGain = second(
      jpegSegment(
        0xe1,
        latin1(XMP_MARK),
        new TextEncoder().encode(gainMapXmp(numbers)),
      ),
    );
    const front = jpeg(
      1,
      400,
      jpegSegment(
        0xe1,
        latin1(XMP_MARK),
        new TextEncoder().encode(
          `<x xmlns:hdrgm="http://ns.adobe.com/hdr-gain-map/1.0/" hdrgm:Version="1.0"><Container:Item Item:Semantic="Primary" Item:Mime="image/jpeg"/><Container:Item Item:Semantic="GainMap" Item:Mime="image/jpeg" Item:Length="${xmpGain.length}"/></x>`,
        ),
      ),
    );
    const found = await jpegGainMap(file(joined([front, xmpGain])));
    expect(await fillOf(found)).toBe(9);
    expect(found?.numbers).toEqual(numbers);
  });

  it('broken marks, an HDR picture in front, or an ordinary JPEG: none, and only its start is read', async () => {
    const ordinary = jpeg(1, 400_000, JFIF);
    let read = 0;
    const blob = file(ordinary);
    const counting = new Proxy(blob, {
      get(target, key) {
        if (key === 'slice') {
          return (from: number, to: number) => {
            read += Math.min(to, target.size) - from;
            return target.slice(from, to);
          };
        }
        const value = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    expect(await jpegGainMap(counting)).toBeNull();
    expect(read).toBeLessThanOrEqual(64 * 1024);

    expect(
      await jpegGainMap(file(gainMapJpeg(jpeg(1, 50), jpeg(7, 50), hdrFront))),
    ).toBeNull();
    // Cut in the middle of the gain map's marks, or of the gain map's place.
    expect(await jpegGainMap(file(made.subarray(0, 5500)))).toBeNull();
    expect(await jpegGainMap(file(made.subarray(0, 60)))).toBeNull();
    expect(await jpegGainMap(new Blob(['not a jpeg']))).toBeNull();
  });

  it('is still there with a resolution or more marks put into the first picture', async () => {
    const plain = gainMapJpeg(jpeg(1, 5000), jpeg(7, 900), numbers);
    const dense = await withDensity(file(plain), 300);
    for (const bytes of [
      new Uint8Array(await dense.arrayBuffer()),
      // Before its own marks, after them, and in place of some.
      jpegSpliced(made, 20, 20, JFIF),
      jpegSpliced(
        plain,
        plain.indexOf(0xdb) - 1,
        plain.indexOf(0xdb) - 1,
        JFIF,
      ),
      jpegSpliced(made, 2, 20, new Uint8Array()),
    ]) {
      expect(await fillOf(await jpegGainMap(file(bytes)))).toBe(7);
      const mpf = mpfOf(bytes);
      const [first, second] = mpf?.entries ?? [];
      expect(first.size + second.size).toBe(bytes.length);
      expect((mpf?.origin ?? 0) + second.place).toBe(first.size);
    }
  });

  it('a JPEG’s turn is read from its Exif, either way round', async () => {
    const exif = (turn: number, little: boolean) => {
      const tiff = new DataView(new ArrayBuffer(26));
      tiff.setUint16(0, little ? 0x4949 : 0x4d4d);
      tiff.setUint16(2, 42, little);
      tiff.setUint32(4, 8, little);
      tiff.setUint16(8, 1, little);
      tiff.setUint16(10, 0x0112, little);
      tiff.setUint16(12, 3, little);
      tiff.setUint32(14, 1, little);
      tiff.setUint16(18, turn, little);
      return jpegSegment(0xe1, latin1('Exif\0\0'), new Uint8Array(tiff.buffer));
    };
    for (const little of [true, false]) {
      const start = await jpegHead(file(jpeg(1, 10, exif(6, little))));
      expect(
        jpegOrientation(start?.head as Uint8Array, start?.segments ?? []),
      ).toBe(6);
    }
    const none = await jpegHead(file(jpeg(1, 10, JFIF)));
    expect(
      jpegOrientation(none?.head as Uint8Array, none?.segments ?? []),
    ).toBe(1);
  });
});

const word = (v: number) => Uint8Array.of(v >>> 24, v >>> 16, v >>> 8, v);
const box = (type: string, ...parts: Uint8Array[]) =>
  joined([
    word(parts.reduce((sum, part) => sum + part.length, 8)),
    latin1(type),
    ...parts,
  ]);

/** An AVIF as the encoder writes one: a picture of `data`, and its alpha when given. */
function avif(data: Uint8Array, alpha?: Uint8Array, turn?: number) {
  const ids = alpha ? [1, 2] : [1];
  const datas = alpha ? [data, alpha] : [data];
  const meta = (from: number) => {
    let at = from;
    return box(
      'meta',
      word(0),
      box('hdlr', word(0), word(0), latin1('pict'), new Uint8Array(13)),
      box('pitm', word(0), Uint8Array.of(0, 1)),
      box(
        'iloc',
        word(0),
        Uint8Array.of(0x44, 0, 0, ids.length),
        ...ids.map((id, k) => {
          const place = joined([
            Uint8Array.of(0, id, 0, 0, 0, 1),
            word(at),
            word(datas[k].length),
          ]);
          at += datas[k].length;
          return place;
        }),
      ),
      box(
        'iinf',
        word(0),
        Uint8Array.of(0, ids.length),
        ...ids.map((id) =>
          box(
            'infe',
            word(0x02000000),
            Uint8Array.of(0, id, 0, 0),
            latin1('av01Color\0'),
          ),
        ),
      ),
      ...(alpha
        ? [box('iref', word(0), box('auxl', Uint8Array.of(0, 2, 0, 1, 0, 1)))]
        : []),
      box(
        'iprp',
        box(
          'ipco',
          box('ispe', word(0), word(40), word(30)),
          box('pixi', word(0), Uint8Array.of(3, 10, 10, 10)),
          box('av1C', Uint8Array.of(0x81, 0x20, 0x40, 0)),
          box('colr', latin1('nclx'), Uint8Array.of(0, 1, 0, 13, 0, 6, 0x80)),
          box('irot', Uint8Array.of(turn ?? 0)),
        ),
        box(
          'ipma',
          word(0),
          word(ids.length),
          Uint8Array.of(0, 1, 5, 1, 2, 0x83, 4, 0x85),
          ...(alpha ? [Uint8Array.of(0, 2, 3, 1, 2, 0x83)] : []),
        ),
      ),
    );
  };
  const brands = box(
    'ftyp',
    latin1('avif'),
    word(0),
    latin1('avifmif1miafMA1A'),
  );
  return joined([
    brands,
    meta(brands.length + meta(0).length + 8),
    box('mdat', ...datas),
  ]);
}

describe('an AVIF with a gain map', () => {
  const base = avif(new Uint8Array(500).fill(1), new Uint8Array(40).fill(2), 3);
  const gain = avif(new Uint8Array(90).fill(7));
  const made = gainMapAvif(base, gain, numbers, {
    primaries: 12,
    transfer: 13,
  });

  const dataOf = (bytes: Uint8Array, id: number) =>
    heifItemsOf(bytes)
      ?.placesOf.get(id)
      ?.flatMap(({ start, end }) => [...bytes.subarray(start, end)]);

  it('opens as the front picture, its alpha and turn kept, in the colors said', () => {
    const items = heifItemsOf(made);
    expect(items?.primary).toBe(1);
    expect(dataOf(made, 1)).toEqual(Array(500).fill(1));
    const alpha = items?.references.find(({ type }) => type === 'auxl');
    expect(alpha?.to).toEqual([1]);
    expect(dataOf(made, alpha?.from ?? 0)).toEqual(Array(40).fill(2));
    expect(heifInfoOf(made)).toMatchObject({
      codec: 'av1',
      bits: 10,
      cicp: { primaries: 12, transfer: 13, matrix: 6, fullRange: true },
      transforms: [{ kind: 'turn', quarters: 3 }],
    });
  });

  it('its gain map is found, with its numbers and the front picture’s turn', () => {
    const found = avifGainMap(made);
    expect(found?.numbers).toEqual(numbers);
    expect(found?.transforms).toEqual([{ kind: 'turn', quarters: 3 }]);
    expect(found?.colors).toMatchObject({ primaries: 12, transfer: 16 });
    const copy = found?.gain as Uint8Array;
    expect(dataOf(copy, heifItemsOf(copy)?.primary ?? 0)).toEqual(
      Array(90).fill(7),
    );
    // Hidden: no viewer lists it beside the picture.
    const items = heifItemsOf(made)?.items ?? [];
    expect(items.filter(({ hidden }) => hidden)).toHaveLength(1);
    expect(heifItemsOf(made)?.alternatives).toEqual([[2, 1]]);
  });

  it('none in an ordinary one, one whose marks are broken, or with an HDR picture in front', () => {
    expect(avifGainMap(base)).toBeNull();
    const colors = { primaries: 1, transfer: 13 };
    expect(avifGainMap(gainMapAvif(base, gain, hdrFront, colors))).toBeNull();
    const broken = made.slice();
    const [place] = heifItemsOf(made)?.placesOf.get(2) ?? [];
    broken[place.start + 2] = 9;
    expect(avifGainMap(broken)).toBeNull();
    expect(avifGainMap(made.subarray(0, 200))).toBeNull();
    expect(avifGainMap(new Uint8Array(4))).toBeNull();
  });

  it('a picture alone is given other colors, its data as it is', () => {
    const profile = new Uint8Array(200).fill(5);
    const named = avifWithColors(base, { icc: profile });
    expect(heifInfoOf(named)?.icc).toEqual(profile);
    expect(dataOf(named, 1)).toEqual(Array(500).fill(1));
  });
});

describe('what is said about a photo, in an AVIF', () => {
  const xmpItem = (bytes: Uint8Array) => {
    const file = heifItemsOf(bytes);
    const items = (file?.items ?? []).filter(({ type }) => type === 'mime');
    expect(items).toHaveLength(1);
    const [item] = items;
    expect(item.content).toBe('application/rdf+xml');
    // About the picture the file opens as.
    expect(file?.references.filter(({ from }) => from === item.id)).toEqual([
      { type: 'cdsc', from: item.id, to: [file?.primary] },
    ]);
    return new TextDecoder().decode(Uint8Array.from(dataOf(bytes, item.id)));
  };
  const dataOf = (bytes: Uint8Array, id: number) =>
    (heifItemsOf(bytes)?.placesOf.get(id) ?? []).flatMap(({ start, end }) => [
      ...bytes.subarray(start, end),
    ]);
  const base = avif(new Uint8Array(500).fill(1), new Uint8Array(40).fill(2), 3);
  const gained = gainMapAvif(base, avif(new Uint8Array(90).fill(7)), numbers, {
    primaries: 12,
    transfer: 13,
  });

  it('is put beside its pictures: every one of them, and its gain map, as it was', () => {
    for (const file of [avif(new Uint8Array(300).fill(4)), base, gained]) {
      let asked: string | null | undefined;
      const said = avifWithXmp(file, (before) => {
        asked = before;
        return '<x>© Someone</x>';
      }) as Uint8Array;
      expect(asked).toBeNull();
      expect(xmpItem(said)).toBe('<x>© Someone</x>');
      for (const { id } of heifItemsOf(file)?.items ?? []) {
        expect(dataOf(said, id)).toEqual(dataOf(file, id));
      }
      expect(heifInfoOf(said)).toEqual(heifInfoOf(file));
      const [now, before] = [said, file].map((each) => heifItemsOf(each));
      expect(now?.references.slice(0, -1)).toEqual(before?.references);
      expect(now?.alternatives).toEqual(before?.alternatives);
      // Before the pictures: a reader of the file's start finds it.
      const [place] = now?.placesOf.get(now.items.at(-1)?.id ?? 0) ?? [];
      const [picture] = now?.placesOf.get(now.primary) ?? [];
      expect(place.end).toBeLessThanOrEqual(picture.start);
    }
    const found = avifGainMap(avifWithXmp(gained, () => '<x/>') as Uint8Array);
    expect(found?.numbers).toEqual(numbers);
    expect(dataOf(found?.gain as Uint8Array, 3)).toEqual(Array(90).fill(7));
  });

  it('takes the place of what it said before, handed over, none of it left', () => {
    const once = avifWithXmp(gained, () => '<x>An older title</x>');
    const twice = avifWithXmp(once as Uint8Array, (before) =>
      `${before}`.replace('An older', 'A'),
    ) as Uint8Array;
    expect(xmpItem(twice)).toBe('<x>A title</x>');
    expect(new TextDecoder('latin1').decode(twice)).not.toContain('older');
    expect(dataOf(twice, 1)).toEqual(Array(500).fill(1));
    expect(avifGainMap(twice)?.numbers).toEqual(numbers);
  });

  it('keeps an item whose data is in the list’s own box, ids of four bytes', () => {
    // A grid of one picture, as libheif writes it: how it is laid out in `idat`.
    const meta = (at: number) =>
      box(
        'meta',
        word(0),
        box('pitm', word(0), Uint8Array.of(0, 1)),
        box(
          'iloc',
          word(0x01000000),
          Uint8Array.of(0x44, 0, 0, 2),
          joined([Uint8Array.of(0, 1, 0, 1, 0, 0, 0, 1), word(2), word(6)]),
          joined([Uint8Array.of(0, 2, 0, 0, 0, 0, 0, 1), word(at), word(30)]),
        ),
        box(
          'iinf',
          word(0x01000000),
          word(2),
          ...['grid', 'av01'].map((type, k) =>
            box(
              'infe',
              word(0x02000000),
              Uint8Array.of(0, k + 1, 0, 0),
              latin1(`${type}\0`),
            ),
          ),
        ),
        box(
          'iref',
          word(0x01000000),
          box('dimg', word(1), Uint8Array.of(0, 1), word(2)),
        ),
        box('iprp', box('ipco'), box('ipma', word(0), word(0))),
        box('idat', Uint8Array.of(9, 9, 5, 5, 5, 5, 5, 5)),
      );
    const brands = box('ftyp', latin1('avif'), word(0), latin1('mif1'));
    const file = joined([
      brands,
      meta(brands.length + meta(0).length + 8),
      box('mdat', new Uint8Array(30).fill(8)),
    ]);
    const said = avifWithXmp(file, () => '<x>words</x>') as Uint8Array;
    expect(xmpItem(said)).toBe('<x>words</x>');
    expect(dataOf(said, 1)).toEqual(Array(6).fill(5));
    expect(dataOf(said, 2)).toEqual(Array(30).fill(8));
    expect(heifItemsOf(said)?.references[0]).toEqual({
      type: 'dimg',
      from: 1,
      to: [2],
    });
  });

  it('is not put where the rest would be lost: a sequence, a broken file, another format', () => {
    const say = () => '<x/>';
    expect(avifWithXmp(joined([base, box('moov')]), say)).toBeNull();
    expect(avifWithXmp(base.subarray(0, 100), say)).toBeNull();
    expect(avifWithXmp(jpeg(1, 50), say)).toBeNull();
  });
});
