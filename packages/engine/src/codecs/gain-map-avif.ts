import type { Cicp } from '../color/cicp';
import {
  type GainMapNumbers,
  hdrInFront,
  isoMetadata,
  readIsoMetadata,
} from './gain-map';
import { type HeifTransform, heifInfoOf, isHeifFile } from './heif-file';
import { boxText, type HeifItems, heifItemsOf } from './heif-items';
import { joined, latin1 } from './jpeg-segments';

/*
 * An AVIF with a gain map (AVIF 1.1 §4.2.2, ISO/IEC 23008-12 Amd 1): the
 * ordinary picture is the one the file opens as, the gain map a hidden
 * picture beside it, and a `tmap` item made of the two says how to put it
 * on; an `altr` group says a viewer that can should show that one first.
 * Written from two finished AVIFs, their pictures' data as it is: the
 * browser's WebAssembly encoder knows no gain maps. Pure, on the bytes.
 */

type Bytes = Uint8Array<ArrayBuffer>;

/** What an AVIF's colors are said by: numbers, or a profile. */
export type AvifColors = Cicp | { icc: Uint8Array };

const u16 = (...values: number[]) =>
  Uint8Array.from(values.flatMap((v) => [(v >> 8) & 255, v & 255]));
const u32 = (...values: number[]) =>
  Uint8Array.from(
    values.flatMap((v) => [
      (v >>> 24) & 255,
      (v >>> 16) & 255,
      (v >>> 8) & 255,
      v & 255,
    ]),
  );

const box = (type: string, ...parts: Uint8Array[]): Bytes => {
  const size = parts.reduce((sum, part) => sum + part.length, 8);
  return joined([u32(size), latin1(type), ...parts]);
};
/** A box that starts with its version and flags. */
const full = (type: string, flags: number, ...parts: Uint8Array[]) =>
  box(type, u32(flags), ...parts);

const colorBox = (colors: AvifColors) =>
  'icc' in colors
    ? box('colr', latin1('prof'), colors.icc)
    : box(
        'colr',
        latin1('nclx'),
        u16(colors.primaries, colors.transfer, colors.matrix),
        Uint8Array.of(colors.fullRange ? 0x80 : 0),
      );

/** A picture of an AVIF as it is put into another: its data and its property boxes. */
type Picture = {
  type: string;
  data: Uint8Array;
  properties: { bytes: Uint8Array; type: string; essential: boolean }[];
};

function pictureOf(bytes: Uint8Array, file: HeifItems, id: number): Picture {
  const places = file.placesOf.get(id);
  const item = file.items.find((each) => each.id === id);
  if (!places || !item) throw new Error('This AVIF’s picture can’t be read.');
  return {
    type: item.type,
    data: joined(places.map(({ start, end }) => bytes.subarray(start, end))),
    properties: (file.propertiesOf.get(id) ?? []).flatMap(
      ({ index, essential }) => {
        const own = file.properties[index - 1];
        return own
          ? [
              {
                bytes: box(own.type, bytes.subarray(own.start, own.end)),
                type: own.type,
                essential,
              },
            ]
          : [];
      },
    ),
  };
}

/** Its colors said by `colors`: any it had said gone. */
const colored = (picture: Picture, colors: AvifColors): Picture => ({
  ...picture,
  properties: [
    ...picture.properties.filter(({ type }) => type !== 'colr'),
    { bytes: colorBox(colors), type: 'colr', essential: false },
  ],
});

/** How the matrix and range of an AVIF's own samples are said. */
function samplesOf(bytes: Uint8Array): Pick<Cicp, 'matrix' | 'fullRange'> {
  const cicp = heifInfoOf(bytes)?.cicp;
  return { matrix: cicp?.matrix ?? 6, fullRange: cicp?.fullRange ?? true };
}

type Entry = {
  id: number;
  name: string;
  hidden: boolean;
  picture: Picture;
};

/** The file of `entries` (the first the one it opens as), `references` between them, `alternatives` the best first. */
function avifOf(
  brands: Uint8Array,
  entries: Entry[],
  references: Uint8Array[],
  alternatives: number[],
): Bytes {
  const properties: Uint8Array[] = [];
  /** A property's place in the list, the same one kept once. */
  const placeOf = (bytes: Uint8Array) => {
    const at = properties.findIndex(
      (each) =>
        each.length === bytes.length && each.every((v, i) => v === bytes[i]),
    );
    if (at >= 0) return at + 1;
    properties.push(bytes);
    return properties.length;
  };
  const associations = entries.map(({ id, picture }) =>
    joined([
      u16(id),
      Uint8Array.of(picture.properties.length),
      Uint8Array.from(
        picture.properties.map(
          ({ bytes, essential }) => placeOf(bytes) | (essential ? 0x80 : 0),
        ),
      ),
    ]),
  );
  const iprp = box(
    'iprp',
    box('ipco', ...properties),
    full('ipma', 0, u32(entries.length), ...associations),
  );
  const iinf = full(
    'iinf',
    0,
    u16(entries.length),
    ...entries.map(({ id, name, hidden, picture }) =>
      full(
        'infe',
        0x02000000 | (hidden ? 1 : 0),
        u16(id, 0),
        latin1(`${picture.type}${name}\0`),
      ),
    ),
  );
  const metaAt = (from: number) => {
    let at = from;
    const places = entries.map(({ id, picture }) => {
      const place = joined([u16(id, 0, 1), u32(at, picture.data.length)]);
      at += picture.data.length;
      return place;
    });
    return full(
      'meta',
      0,
      full('hdlr', 0, u32(0), latin1('pict'), u32(0, 0, 0), latin1('\0')),
      full('pitm', 0, u16(entries[0].id)),
      full('iloc', 0, u16(0x4400, entries.length), ...places),
      iinf,
      ...(references.length ? [full('iref', 0, ...references)] : []),
      iprp,
      ...(alternatives.length
        ? [
            box(
              'grpl',
              full('altr', 0, u32(100, alternatives.length, ...alternatives)),
            ),
          ]
        : []),
    );
  };
  const start = brands.length + metaAt(0).length + 8;
  return joined([
    brands,
    metaAt(start),
    box('mdat', ...entries.map(({ picture }) => picture.data)),
  ]);
}

/** The file's `ftyp` box, with `tmap` among its brands. */
function toneMapBrands(bytes: Uint8Array): Bytes {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return box('ftyp', bytes.subarray(8, view.getUint32(0)), latin1('tmap'));
}

const COLOR = 1;
const TONE_MAP = 2;
const GAIN = 3;
const ALPHA = 4;

/**
 * One AVIF of the front picture `base` and its gain map `gain`, both AVIFs
 * of one picture (and `base`'s alpha), its colors said by `colors`.
 */
export function gainMapAvif(
  base: Uint8Array,
  gain: Uint8Array,
  numbers: GainMapNumbers,
  colors: Pick<Cicp, 'primaries' | 'transfer'> | { icc: Uint8Array },
): Bytes {
  const file = heifItemsOf(base);
  const second = heifItemsOf(gain);
  if (!file || !second) throw new Error('These AVIFs can’t be read.');
  const own = samplesOf(base);
  const front = colored(
    pictureOf(base, file, file.primary),
    'icc' in colors ? colors : { ...colors, ...own },
  );
  const alpha = file.references.find(
    ({ type, to }) => type === 'auxl' && to.includes(file.primary),
  );
  const size = front.properties.filter(({ type }) => type === 'ispe');
  const entries: Entry[] = [
    { id: COLOR, name: 'Color', hidden: false, picture: front },
    {
      id: TONE_MAP,
      name: 'GMap',
      hidden: false,
      picture: {
        type: 'tmap',
        data: joined([Uint8Array.of(0), isoMetadata(numbers)]),
        properties: [
          ...size,
          {
            // The other picture's colors: the front one's primaries, as PQ.
            bytes: colorBox({
              primaries: 'icc' in colors ? 1 : colors.primaries,
              transfer: 16,
              matrix: 6,
              fullRange: true,
            }),
            type: 'colr',
            essential: false,
          },
        ],
      },
    },
    {
      id: GAIN,
      name: 'GMap',
      hidden: true,
      // Numbers, not colors.
      picture: colored(pictureOf(gain, second, second.primary), {
        primaries: 2,
        transfer: 2,
        ...samplesOf(gain),
      }),
    },
  ];
  const references = [box('dimg', u16(TONE_MAP, 2, COLOR, GAIN))];
  if (alpha) {
    entries.push({
      id: ALPHA,
      name: 'Alpha',
      hidden: false,
      picture: pictureOf(base, file, alpha.from),
    });
    references.push(box('auxl', u16(ALPHA, 1, COLOR)));
  }
  return avifOf(toneMapBrands(base), entries, references, [TONE_MAP, COLOR]);
}

/** An AVIF of one picture with its colors said by `colors`. */
export function avifWithColors(
  bytes: Uint8Array,
  colors: Pick<Cicp, 'primaries' | 'transfer'> | { icc: Uint8Array },
): Bytes {
  const file = heifItemsOf(bytes);
  if (!file) throw new Error('This AVIF can’t be read.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const alpha = file.references.find(
    ({ type, to }) => type === 'auxl' && to.includes(file.primary),
  );
  const entries: Entry[] = [
    {
      id: COLOR,
      name: 'Color',
      hidden: false,
      picture: colored(
        pictureOf(bytes, file, file.primary),
        'icc' in colors ? colors : { ...colors, ...samplesOf(bytes) },
      ),
    },
  ];
  if (alpha) {
    entries.push({
      id: ALPHA,
      name: 'Alpha',
      hidden: false,
      picture: pictureOf(bytes, file, alpha.from),
    });
  }
  return avifOf(
    box('ftyp', bytes.subarray(8, view.getUint32(0))),
    entries,
    alpha ? [box('auxl', u16(ALPHA, 1, COLOR))] : [],
    [],
  );
}

/** An AVIF's gain map: a copy of the file that opens as it, how to read it, and the front picture's turns. */
export type AvifGainMap = {
  gain: Bytes;
  numbers: GainMapNumbers;
  /** What a viewer applies to the front picture: the gain map's too. */
  transforms: HeifTransform[];
  /** The other picture's colors, where the gains are of them. */
  colors: Cicp | null;
};

/** Whether a file's brands name tone-mapped pictures. */
function namesToneMaps(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = Math.min(bytes.length, view.getUint32(0));
  for (let at = 16; at + 4 <= end; at += 4) {
    if (boxText(bytes, at) === 'tmap') return true;
  }
  return false;
}

/** The gain map in an AVIF, or null: none a viewer would use, or one that can't be read, or a front picture that is HDR itself. */
export function avifGainMap(bytes: Uint8Array): AvifGainMap | null {
  if (!isHeifFile(bytes) || !namesToneMaps(bytes)) return null;
  const file = heifItemsOf(bytes);
  const info = heifInfoOf(bytes);
  if (!file || info?.codec !== 'av1') return null;
  const { primary } = file;
  const made = file.references.find(
    ({ type, from, to }) =>
      type === 'dimg' &&
      to.length === 2 &&
      to[0] === primary &&
      file.items.some((item) => item.id === from && item.type === 'tmap') &&
      // Offered before the picture itself.
      file.alternatives.some(
        (group) =>
          group.includes(from) &&
          group.includes(primary) &&
          group.indexOf(from) < group.indexOf(primary),
      ),
  );
  if (!made) return null;
  const places = file.placesOf.get(made.from) ?? [];
  const said = joined(
    places.map(({ start, end }) => bytes.subarray(start, end)),
  );
  if (said[0] !== 0) return null;
  const numbers = readIsoMetadata(said.subarray(1));
  if (!numbers || hdrInFront(numbers)) return null;
  // The same file, opening as its gain map.
  const gain = bytes.slice();
  const view = new DataView(gain.buffer);
  const { at, bytes: wide } = file.primaryAt;
  if (wide === 2) view.setUint16(at, made.to[1]);
  else view.setUint32(at, made.to[1]);
  const color = (file.propertiesOf.get(made.from) ?? [])
    .map(({ index }) => file.properties[index - 1])
    .find(
      (each) =>
        each?.type === 'colr' &&
        boxText(bytes, each.start) === 'nclx' &&
        each.end - each.start >= 11,
    );
  return {
    gain,
    numbers,
    transforms: info.transforms,
    colors: color
      ? {
          primaries: view.getUint16(color.start + 4),
          transfer: view.getUint16(color.start + 6),
          matrix: view.getUint16(color.start + 8),
          fullRange: (gain[color.start + 10] & 0x80) !== 0,
        }
      : null,
  };
}
