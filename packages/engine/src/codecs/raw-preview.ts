import type { Size } from '../core/types';
import { pictureSize } from './picture-size';

/*
 * The JPEG pictures a camera puts in its RAW file, for its own screen: most
 * RAWs carry one of 1600 px or more. Read where the file says they are
 * (TIFF's directories: CR2, NEF, ARW, DNG, PEF, SRW, RW2, and ORF's in
 * Olympus' maker note; RAF's head; CR3's boxes), so a folder of them is
 * looked over without decoding a sensor, as photographers' browsers do.
 * Only the parts named are read, never the whole file.
 */

/** One of them: its file as it lies in the RAW, its size, and how the camera was held. */
export type RawPreview = {
  picture: Blob;
  size: Size;
  /** The largest there is: about the photo's own. */
  largest: Size;
  /** The RAW's Orientation (1–8, as EXIF counts them); null where the picture says it itself. */
  orientation: number | null;
};

type Place = { at: number; length: number };

/** Reads a file's parts, a chunk of it at a time. */
class Parts {
  private readonly chunks = new Map<number, Promise<Uint8Array>>();
  constructor(private readonly file: Blob) {}

  static readonly CHUNK = 1 << 18;

  /** `length` bytes from `at`; fewer at the file's end. */
  async bytes(at: number, length: number): Promise<Uint8Array> {
    const end = Math.min(this.file.size, at + length);
    if (at < 0 || at >= end) return new Uint8Array(0);
    const first = Math.floor(at / Parts.CHUNK);
    const last = Math.floor((end - 1) / Parts.CHUNK);
    const read: Uint8Array[] = [];
    for (let k = first; k <= last; k++) read.push(await this.chunk(k));
    if (first === last) {
      const from = at - first * Parts.CHUNK;
      return read[0].subarray(from, from + end - at);
    }
    const out = new Uint8Array(end - at);
    for (const [i, chunk] of read.entries()) {
      const start = (first + i) * Parts.CHUNK;
      const from = Math.max(at, start);
      const to = Math.min(end, start + chunk.length);
      out.set(chunk.subarray(from - start, to - start), from - at);
    }
    return out;
  }

  async view(at: number, length: number): Promise<DataView> {
    const bytes = await this.bytes(at, length);
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  private chunk(k: number): Promise<Uint8Array> {
    let chunk = this.chunks.get(k);
    if (!chunk) {
      const at = k * Parts.CHUNK;
      chunk = this.file
        .slice(at, at + Parts.CHUNK)
        .arrayBuffer()
        .then((buffer) => new Uint8Array(buffer));
      this.chunks.set(k, chunk);
    }
    return chunk;
  }
}

const ascii = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, at + length));

const SHORT = 3;
const LONG = 4;
const IFD = 13;

const STRIPS_AT = 0x111;
const STRIP_LENGTHS = 0x117;
const ORIENTATION = 0x112;
const SUB_IFDS = 0x14a;
const JPEG_AT = 0x201;
const JPEG_LENGTH = 0x202;
/** Panasonic's own: the picture itself as a value. */
const JPEG_ITSELF = 0x2e;
const EXIF = 0x8769;
const MAKER_NOTE = 0x927c;
/** Olympus' camera settings in its maker note, and where they put the picture. */
const CAMERA_SETTINGS = 0x2020;
const PREVIEW_AT = 0x101;
const PREVIEW_LENGTH = 0x102;

/** No more directories than any camera writes: a damaged file ends. */
const MOST_IFDS = 64;
const MOST_ENTRIES = 1024;

type Entry = {
  /** Its values when they are whole numbers. */
  values: number[];
  /** Where its value is, and how many bytes it has when each is one. */
  place: Place;
};

/** A TIFF directory's entries, places counted from `base`. */
async function readIfd(
  parts: Parts,
  base: number,
  little: boolean,
  offset: number,
): Promise<{ entries: Map<number, Entry>; next: number }> {
  const entries = new Map<number, Entry>();
  const head = await parts.view(base + offset, 2);
  const count = head.byteLength === 2 ? head.getUint16(0, little) : 0;
  if (!count || count > MOST_ENTRIES) return { entries, next: 0 };
  const body = await parts.view(base + offset + 2, count * 12 + 4);
  for (let i = 0; i * 12 + 12 <= body.byteLength && i < count; i++) {
    const at = i * 12;
    const type = body.getUint16(at + 2, little);
    const many = body.getUint32(at + 4, little);
    const each = type === SHORT ? 2 : type === LONG || type === IFD ? 4 : 1;
    const value =
      each * many <= 4 ? offset + 2 + at + 8 : body.getUint32(at + 8, little);
    const values: number[] = [];
    if (each > 1 && many <= MOST_IFDS) {
      const view = await parts.view(base + value, each * many);
      for (let k = 0; (k + 1) * each <= view.byteLength; k++) {
        values.push(
          each === 2
            ? view.getUint16(k * 2, little)
            : view.getUint32(k * 4, little),
        );
      }
    }
    entries.set(body.getUint16(at, little), {
      values,
      place: { at: base + value, length: many },
    });
  }
  const next =
    body.byteLength >= count * 12 + 4 ? body.getUint32(count * 12, little) : 0;
  return { entries, next };
}

/** Olympus' picture, which only its maker note names, counted from the note's own start. */
async function inMakerNote(parts: Parts, note: number): Promise<Place[]> {
  const head = await parts.bytes(note, 16);
  const is = ascii(head, 0, 10);
  // "OLYMPUS\0II\3\0" and "OM SYSTEM\0\0\0II\4\0": the byte order, then the directory.
  const start = is.startsWith('OLYMPUS\0')
    ? 8
    : is.startsWith('OM SYSTEM')
      ? 12
      : 0;
  if (!start) return [];
  const little = ascii(head, start, 2) === 'II';
  const { entries } = await readIfd(parts, note, little, start + 4);
  const settings = entries.get(CAMERA_SETTINGS);
  if (!settings) return [];
  const at = settings.values[0] ?? settings.place.at - note;
  const inside = (await readIfd(parts, note, little, at)).entries;
  const from = inside.get(PREVIEW_AT)?.values[0];
  const length = inside.get(PREVIEW_LENGTH)?.values[0];
  return from && length ? [{ at: note + from, length }] : [];
}

/** The pictures a TIFF's directories name, and its Orientation. */
async function inTiff(
  parts: Parts,
): Promise<{ places: Place[]; orientation: number | null }> {
  const head = await parts.view(0, 8);
  const little = head.getUint8(0) === 0x49;
  const places: Place[] = [];
  let orientation: number | null = null;
  const seen = new Set<number>();
  const waiting = [head.getUint32(4, little)];
  while (waiting.length && seen.size < MOST_IFDS) {
    const offset = waiting.shift() as number;
    if (!offset || seen.has(offset)) continue;
    seen.add(offset);
    const { entries, next } = await readIfd(parts, 0, little, offset);
    const only = (tag: number) => {
      const values = entries.get(tag)?.values;
      return values?.length === 1 ? values[0] : null;
    };
    orientation ??= only(ORIENTATION);
    for (const [from, long] of [
      [JPEG_AT, JPEG_LENGTH],
      [STRIPS_AT, STRIP_LENGTHS],
    ]) {
      const at = only(from);
      const length = only(long);
      if (at && length) places.push({ at, length });
    }
    const itself = entries.get(JPEG_ITSELF);
    if (itself) places.push(itself.place);
    const note = entries.get(MAKER_NOTE);
    if (note) places.push(...(await inMakerNote(parts, note.place.at)));
    waiting.push(
      ...(entries.get(SUB_IFDS)?.values ?? []),
      ...(entries.get(EXIF)?.values ?? []),
      next,
    );
  }
  return { places, orientation };
}

/** Canon's box of the picture for the camera's screen, and of what its files say. */
const PREVIEW_BOX = 'eaf42b5e1c984b88b9fbb7dc406e4d16';
const CANON_BOX = '85c0b687820f11e08111f4ce462b6a48';

/** The pictures a CR3's boxes name, and its Orientation. */
async function inBoxes(
  parts: Parts,
  size: number,
): Promise<{ places: Place[]; orientation: number | null }> {
  const places: Place[] = [];
  let orientation: number | null = null;
  const walk = async (from: number, to: number, depth: number) => {
    for (let at = from, k = 0; at + 8 <= to && k < MOST_IFDS; k++) {
      const bytes = await parts.bytes(at, 32);
      if (bytes.length < 8) return;
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
      const type = ascii(bytes, 4, 4);
      let length = view.getUint32(0);
      let head = 8;
      if (length === 1 && bytes.length >= 16) {
        length = Number(view.getBigUint64(8));
        head = 16;
      } else if (length === 0) length = to - at;
      if (length < head) return;
      const end = Math.min(to, at + length);
      if (type === 'moov' && depth < 2) await walk(at + head, end, depth + 1);
      else if (type === 'uuid') {
        const id = [...bytes.subarray(head, head + 16)]
          .map((byte) => byte.toString(16).padStart(2, '0'))
          .join('');
        if (id === CANON_BOX) await walk(at + head + 16, end, depth + 1);
        // Eight bytes of its own before the boxes in it.
        if (id === PREVIEW_BOX) await walk(at + head + 24, end, depth + 1);
      } else if (type === 'PRVW' && bytes.length >= 24) {
        places.push({ at: at + 24, length: view.getUint32(20) });
      } else if (type === 'CMT1') {
        // What a TIFF's first directory says.
        const start = at + head;
        const little = ascii(bytes, head, 2) === 'II';
        const { entries } = await readIfd(
          parts,
          start,
          little,
          (await parts.view(start + 4, 4)).getUint32(0, little),
        );
        orientation = entries.get(ORIENTATION)?.values[0] ?? null;
      } else if (type === 'mdat') {
        // The first of its data is the photo as a JPEG, whole.
        places.push({ at: at + head, length: end - at - head });
      }
      at += length;
    }
  };
  await walk(0, size, 0);
  return { places, orientation };
}

/** How much of a JPEG is read for its size: what comes before its frame. */
const JPEG_HEAD = 1 << 18;

/**
 * The picture a camera put in a RAW file whose longer side is `least` px or
 * more, the smallest of them, or the largest there is; null when it has none.
 */
export async function rawPreview(
  file: Blob,
  least: number,
): Promise<RawPreview | null> {
  const parts = new Parts(file);
  const head = await parts.bytes(0, 100);
  if (head.length < 100) return null;
  const start = ascii(head, 0, 4);
  let found: { places: Place[]; orientation: number | null };
  if (ascii(head, 0, 8) === 'FUJIFILM') {
    // The JPEG says how the camera was held itself.
    const view = new DataView(head.buffer, head.byteOffset, head.length);
    found = {
      places: [{ at: view.getUint32(84), length: view.getUint32(88) }],
      orientation: null,
    };
  } else if (ascii(head, 4, 4) === 'ftyp') {
    found = await inBoxes(parts, file.size);
  } else if (start.startsWith('II') || start.startsWith('MM')) {
    found = await inTiff(parts);
  } else return null;

  const pictures: { place: Place; size: Size }[] = [];
  for (const place of found.places) {
    const bytes = await parts.bytes(
      place.at,
      Math.min(JPEG_HEAD, place.length),
    );
    // Not the sensor's own data, which some keep as a lossless JPEG.
    const size = isDrawable(bytes) ? pictureSize(bytes) : null;
    if (size) pictures.push({ place, size });
  }
  if (!pictures.length) return null;
  const long = ({ size }: { size: Size }) => Math.max(size.width, size.height);
  pictures.sort((a, b) => long(a) - long(b));
  const last = pictures[pictures.length - 1];
  const { place, size } =
    pictures.find((picture) => long(picture) >= least) ?? last;
  return {
    picture: file.slice(place.at, place.at + place.length, 'image/jpeg'),
    size,
    largest: last.size,
    orientation: found.orientation,
  };
}

/** Whether a JPEG's frame is one a browser draws: baseline, extended or progressive. */
function isDrawable(bytes: Uint8Array): boolean {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  for (let at = 2; at + 4 < bytes.length; ) {
    if (bytes[at] !== 0xff) return false;
    const marker = bytes[at + 1];
    if (marker === 0xff) at += 1;
    else if (marker >= 0xc0 && marker <= 0xc2) return true;
    else if (marker === 0xc3 || marker === 0xda) return false;
    else at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
  }
  return false;
}
