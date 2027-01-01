import { canonBoxes, exifBlock, isCanonRaw } from './file-metadata';
import {
  type Entry,
  numberAt,
  readIfd,
  startsWith,
  type Tiff,
  textAt,
  tiffOf,
} from './tiff-read';

/*
 * The notes a maker's cameras write of their own inside a file's EXIF (as
 * ExifTool documents them): where they are in the file, and the directory
 * of each, in its own byte order and with its places counted from where
 * that maker counts. Pure.
 */

/** A maker's notes: the TIFF they are in, where they begin and end, and whose they are. */
export type MakerNotes = {
  tiff: Tiff;
  at: number;
  size: number;
  make: string;
  model: string;
};

export type Directory = { tiff: Tiff; entries: Map<number, Entry> };

export const bytesOf = ({ view }: Tiff) =>
  new Uint8Array(view.buffer, view.byteOffset, view.byteLength);

/** A directory there, in its own byte order: a program that wrote the file anew may have left the notes as they were. */
function directory(tiff: Tiff, at: number): Directory {
  const { view } = tiff;
  const count =
    at >= 0 && at + 2 <= view.byteLength ? view.getUint16(at, tiff.little) : 0;
  const own = count > 0xff ? { ...tiff, little: !tiff.little } : tiff;
  return { tiff: own, entries: readIfd(own, at) };
}

/** A directory whose places are counted from the notes' own start. */
export const ownDirectory = (
  { tiff, at }: MakerNotes,
  from: number,
  little = tiff.little,
): Directory => directory({ view: tiff.view, little, base: at }, at + from);

/** A tag's numbers, as many as `most`; none when it isn't there. */
export const numbers = (
  { tiff, entries }: Directory,
  tag: number,
  most = Number.POSITIVE_INFINITY,
): number[] => {
  const entry = entries.get(tag);
  if (!entry) return [];
  return Array.from(
    { length: Math.min(most, entry.count) },
    (_, i) => numberAt(tiff, entry, i) ?? Number.NaN,
  );
};
export const number = (from: Directory, tag: number) =>
  numbers(from, tag, 1)[0];

/** Canon's directory: where its notes were when the camera wrote them is told at their end. */
function canon(notes: MakerNotes): Directory {
  const { view } = notes.tiff;
  const end = notes.at + notes.size - 8;
  const footer = end > notes.at ? view.getUint32(end) : 0;
  const was =
    footer === 0x49492a00 || footer === 0x4d4d002a
      ? view.getUint32(end + 4, footer === 0x49492a00)
      : 0;
  return directory(
    was ? { ...notes.tiff, base: notes.at - was } : notes.tiff,
    notes.at,
  );
}

function nikon({ tiff, at }: MakerNotes): Directory | null {
  if (!startsWith(bytesOf(tiff), at, 'Nikon\0\x02')) return null;
  const { view } = tiff;
  const order = view.getUint16(at + 10);
  const own = { view, little: order === 0x4949, base: at + 10 };
  return directory(own, at + 10 + view.getUint32(at + 14, own.little));
}

/** Raw files have the directory at once, JPEGs after a name. */
const sony = ({ tiff, at }: MakerNotes) =>
  directory(tiff, at + (startsWith(bytesOf(tiff), at, 'SONY') ? 12 : 0));

const fujifilm = (notes: MakerNotes) =>
  startsWith(bytesOf(notes.tiff), notes.at, 'FUJIFILM')
    ? ownDirectory(notes, notes.tiff.view.getUint32(notes.at + 8, true), true)
    : null;

/** Olympus' directory, which has others in it (`within`). */
function olympus(notes: MakerNotes): Directory | null {
  const { tiff, at } = notes;
  const bytes = bytesOf(tiff);
  const start = startsWith(bytes, at, 'OLYMPUS\0')
    ? 12
    : startsWith(bytes, at, 'OM SYSTEM\0')
      ? 16
      : 0;
  if (!start) return null;
  const little = tiff.view.getUint16(at + start - 4) === 0x4949;
  return ownDirectory(notes, start, little);
}

function panasonic({ tiff, at, model }: MakerNotes): Directory | null {
  const bytes = bytesOf(tiff);
  // Those sold as Leicas under Leica's name.
  const start = startsWith(bytes, at, 'Panasonic\0')
    ? 12
    : startsWith(bytes, at, 'LEICA\0\0\0') && /LUX|Typ 112|DC25/i.test(model)
      ? 8
      : 0;
  return start ? directory(tiff, at + start) : null;
}

/** Pentax's: after "AOC" in the EXIF's own places, or after its name in its own. */
function pentax(notes: MakerNotes): Directory | null {
  const { tiff, at } = notes;
  const bytes = bytesOf(tiff);
  if (startsWith(bytes, at, 'AOC\0')) return directory(tiff, at + 6);
  if (startsWith(bytes, at, 'PENTAX \0')) {
    return ownDirectory(notes, 10, tiff.view.getUint16(at + 8) === 0x4949);
  }
  return null;
}

/** Who made the camera, of those whose notes are read. */
export type Maker =
  | 'canon'
  | 'nikon'
  | 'sony'
  | 'fujifilm'
  | 'olympus'
  | 'panasonic'
  | 'pentax';

const MAKERS: readonly [
  make: RegExp,
  maker: Maker,
  read: (notes: MakerNotes) => Directory | null,
][] = [
  [/^canon/i, 'canon', canon],
  [/^nikon/i, 'nikon', nikon],
  [/^sony/i, 'sony', sony],
  [/^fujifilm/i, 'fujifilm', fujifilm],
  [/^(olympus|om digital)/i, 'olympus', olympus],
  [/^(panasonic|leica)/i, 'panasonic', panasonic],
  [/^(pentax|ricoh|asahi)/i, 'pentax', pentax],
];

/** Who made a camera, by the make its file says; null for one whose notes aren't read. */
export const makerOf = (make: string): Maker | null =>
  MAKERS.find(([is]) => is.test(make))?.[1] ?? null;

/** The directory of a maker's notes; null when it isn't there, or no one here knows how it is written. */
export const noteDirectory = (notes: MakerNotes): Directory | null =>
  MAKERS.find(([is]) => is.test(notes.make))?.[2](notes) ?? null;

/** A directory in another, by the tag that says where it is. */
export function within(from: Directory, tag: number): Directory | null {
  const at = number(from, tag);
  return at ? directory(from.tiff, (from.tiff.base ?? 0) + at) : null;
}

type Entries = ReadonlyMap<number, Entry>;

/** The maker's notes a DNG made by Adobe's converter keeps, counted from where they were in the camera's file. */
function keptNotes(
  tiff: Tiff,
  main: Entries,
): Pick<MakerNotes, 'tiff' | 'at' | 'size'> | null {
  const kept = main.get(0xc634);
  if (!kept) return null;
  const { view } = tiff;
  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  if (!startsWith(bytes, kept.at, 'Adobe\0')) return null;
  const end = kept.at + kept.count;
  for (let at = kept.at + 6; at + 14 <= end; ) {
    const size = view.getUint32(at + 4);
    if (startsWith(bytes, at, 'MakN')) {
      const start = at + 14;
      return {
        tiff: {
          view,
          little: view.getUint16(at + 8) === 0x4949,
          base: start - view.getUint32(at + 10),
        },
        at: start,
        size: size - 6,
      };
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

/** Notes that are a TIFF of their own, as Canon's CR3 has them. */
function notesAlone(
  bytes: Uint8Array,
  make: string,
  model: string,
): MakerNotes | null {
  const tiff = tiffOf(bytes);
  if (!tiff) return null;
  const at = tiff.view.getUint32(4, tiff.little);
  return { tiff, at, size: bytes.length - at, make, model };
}

/** A file's directories: the photo's, EXIF's, and the maker's notes. */
export type Notes = {
  tiff: Tiff;
  main: Entries;
  /** The TIFF EXIF's directory is in: the same but in Canon's CR3. */
  said: Tiff;
  exif: Entries;
  make: string;
  model: string;
  notes: MakerNotes | null;
};

/** Where a file's bytes have what its camera wrote; null when they have no EXIF. */
export function notesOf(bytes: Uint8Array): Notes | null {
  const canonRaw = isCanonRaw(bytes) ? canonBoxes(bytes) : null;
  const block = canonRaw ? canonRaw.get('CMT1') : exifBlock(bytes);
  const tiff = block && tiffOf(block);
  if (!tiff) return null;
  const first = (of: Tiff) => readIfd(of, of.view.getUint32(4, of.little));
  const main = first(tiff);
  const textOf = (tag: number) => {
    const entry = main.get(tag);
    return entry ? (textAt(tiff, entry) ?? '') : '';
  };
  // Canon's CR3 has each directory as a file of its own.
  const apart = canonRaw?.get('CMT2');
  const said = (apart && tiffOf(apart)) || tiff;
  const pointer = main.get(0x8769);
  const exif = apart
    ? first(said)
    : pointer
      ? readIfd(tiff, numberAt(tiff, pointer) ?? 0)
      : main;
  const [make, model] = [textOf(0x010f), textOf(0x0110)];
  const own = canonRaw?.get('CMT3');
  const entry = exif.get(0x927c);
  const kept = entry
    ? { tiff, at: entry.at, size: entry.count }
    : keptNotes(tiff, main);
  return {
    tiff,
    main,
    said,
    exif,
    make,
    model,
    notes: own
      ? notesAlone(own, make, model)
      : kept && { ...kept, make, model },
  };
}
