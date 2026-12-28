import type { FileMetadata } from '@photo/doc';

/*
 * What a photo's file says about itself, as Lightroom's Metadata panel
 * shows it: the camera's EXIF (camera, lens, exposure, when and where), and
 * the words written into it (IPTC and XMP: title, caption, creator,
 * copyright, keywords). Read from the bytes, nothing loaded: JPEG (APP1
 * Exif and XMP, APP13 IPTC), PNG (eXIf, XMP in iTXt), WebP (EXIF, XMP),
 * TIFF and raw files built on it, and HEIC and others by finding their Exif
 * block. Read only: the app never writes into the person's file.
 */

const utf8 = new TextDecoder('utf-8');
const strictUtf8 = new TextDecoder('utf-8', { fatal: true });
const latin1 = new TextDecoder('latin1');

/** Text as cameras write it: UTF-8, or Latin-1 (a © byte) when it isn't. */
function decode(bytes: Uint8Array): string {
  try {
    return strictUtf8.decode(bytes);
  } catch {
    return latin1.decode(bytes);
  }
}

const textOf = (bytes: Uint8Array) =>
  decode(bytes)
    .replace(/\0+$/g, '')
    .replace(/[\0\s]+/g, ' ')
    .trim();

const startsWith = (bytes: Uint8Array, at: number, ascii: string) => {
  if (at + ascii.length > bytes.length) return false;
  for (let i = 0; i < ascii.length; i++) {
    if (bytes[at + i] !== ascii.charCodeAt(i)) return false;
  }
  return true;
};

const indexOf = (bytes: Uint8Array, ascii: string, from = 0) => {
  const first = ascii.charCodeAt(0);
  for (let at = bytes.indexOf(first, from); at >= 0; ) {
    if (startsWith(bytes, at, ascii)) return at;
    at = bytes.indexOf(first, at + 1);
  }
  return -1;
};

// EXIF (a TIFF structure).

type Tiff = {
  view: DataView;
  little: boolean;
};

type Entry = { tag: number; type: number; count: number; at: number };

const SIZES: Record<number, number> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  7: 1,
  9: 4,
  10: 8,
};

/** An IFD's entries by tag; `at` is where each value is. */
function readIfd({ view, little }: Tiff, offset: number): Map<number, Entry> {
  const entries = new Map<number, Entry>();
  if (offset < 8 || offset + 2 > view.byteLength) return entries;
  const count = view.getUint16(offset, little);
  for (let i = 0; i < count; i++) {
    const at = offset + 2 + i * 12;
    if (at + 12 > view.byteLength) break;
    const tag = view.getUint16(at, little);
    const type = view.getUint16(at + 2, little);
    const many = view.getUint32(at + 4, little);
    const size = (SIZES[type] ?? 1) * many;
    const value = size <= 4 ? at + 8 : view.getUint32(at + 8, little);
    if (value + size > view.byteLength) continue;
    entries.set(tag, { tag, type, count: many, at: value });
  }
  return entries;
}

function numberAt(tiff: Tiff, entry: Entry, index = 0): number | undefined {
  const { view, little } = tiff;
  const at = entry.at + index * (SIZES[entry.type] ?? 1);
  switch (entry.type) {
    case 1:
    case 7:
      return view.getUint8(at);
    case 3:
      return view.getUint16(at, little);
    case 4:
      return view.getUint32(at, little);
    case 9:
      return view.getInt32(at, little);
    case 5: {
      const below = view.getUint32(at + 4, little);
      return below ? view.getUint32(at, little) / below : undefined;
    }
    case 10: {
      const below = view.getInt32(at + 4, little);
      return below ? view.getInt32(at, little) / below : undefined;
    }
    default:
      return undefined;
  }
}

function stringAt({ view }: Tiff, entry: Entry): string | undefined {
  if (entry.type !== 2 && entry.type !== 7 && entry.type !== 1) {
    return undefined;
  }
  const bytes = new Uint8Array(
    view.buffer,
    view.byteOffset + entry.at,
    entry.count,
  );
  return textOf(bytes) || undefined;
}

const round = (value: number, places: number) =>
  Math.round(value * 10 ** places) / 10 ** places;

/**
 * "Canon" + "Canon EOS R5" → "Canon EOS R5"; "FUJIFILM" + "X-T5" →
 * "FUJIFILM X-T5"; "NIKON CORPORATION" + "NIKON Z 6" → "NIKON Z 6".
 */
function cameraOf(make?: string, model?: string): string | undefined {
  if (!model) return make;
  const [brand] = (make ?? '').toLowerCase().split(' ');
  if (!brand || model.toLowerCase().split(' ')[0] === brand) return model;
  return `${make} ${model}`;
}

/** "2026:09:29 18:35:12" → "2026-09-29T18:35:12". */
function dateOf(text?: string): string | undefined {
  const match = text?.match(
    /^(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d):(\d\d)(?::(\d\d))?/,
  );
  if (!match) return undefined;
  const [, y, mo, d, h, mi, s = '00'] = match;
  if (y === '0000') return undefined;
  return `${y}-${mo}-${d}T${h}:${mi}:${s}`;
}

function degreesOf(
  tiff: Tiff,
  entry: Entry | undefined,
  ref: string | undefined,
): number | undefined {
  if (!entry || entry.count < 3) return undefined;
  const [d, m, s] = [0, 1, 2].map((i) => numberAt(tiff, entry, i));
  if (d === undefined || m === undefined || s === undefined) return undefined;
  const value = d + m / 60 + s / 3600;
  return round(ref === 'S' || ref === 'W' ? -value : value, 6);
}

/** What follows the byte order: a TIFF's 42, or Olympus' own ("RO", "RS"). */
const TIFF_MARKS = new Set([42, 0x4f52, 0x5352]);

/** What an EXIF block (a TIFF header onwards) says; `as`: its first directory is that one. */
export function readExif(bytes: Uint8Array, as?: 'exif' | 'gps'): FileMetadata {
  if (bytes.length < 8) return {};
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const order = view.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) return {};
  const tiff: Tiff = { view, little: order === 0x4949 };
  if (!TIFF_MARKS.has(view.getUint16(2, tiff.little))) return {};
  const ifd0 = readIfd(tiff, view.getUint32(4, tiff.little));
  const string = (ifd: Map<number, Entry>, tag: number) => {
    const entry = ifd.get(tag);
    return entry ? stringAt(tiff, entry) : undefined;
  };
  /** A name, which ends where its text does: some cameras leave more after it. */
  const name = (ifd: Map<number, Entry>, tag: number) => {
    const entry = ifd.get(tag);
    if (!entry) return undefined;
    const text = new Uint8Array(view.buffer, view.byteOffset + entry.at);
    const end = text.subarray(0, entry.count).indexOf(0);
    return stringAt(tiff, end < 0 ? entry : { ...entry, count: end });
  };
  const number = (ifd: Map<number, Entry>, tag: number) => {
    const entry = ifd.get(tag);
    return entry ? numberAt(tiff, entry) : undefined;
  };
  const pointer = (tag: number) => {
    const at = number(ifd0, tag);
    return at ? readIfd(tiff, at) : new Map<number, Entry>();
  };
  // Canon's CR3 has each directory as a file of its own.
  const exif = as === 'exif' ? ifd0 : pointer(0x8769);
  const gps = as === 'gps' ? ifd0 : pointer(0x8825);
  const meta: FileMetadata = {};
  const camera = cameraOf(name(ifd0, 0x010f), name(ifd0, 0x0110));
  if (camera) meta.camera = camera;
  const lens = cameraOf(name(exif, 0xa433), name(exif, 0xa434));
  if (lens) meta.lens = lens;
  const focal = number(exif, 0x920a);
  if (focal) meta.focalLength = round(focal, 1);
  const focal35 = number(exif, 0xa405);
  if (focal35) meta.focal35 = focal35;
  const iso = number(exif, 0x8827);
  if (iso) meta.iso = iso;
  const shutter = number(exif, 0x829a);
  if (shutter) meta.shutter = round(shutter, 6);
  const aperture = number(exif, 0x829d);
  if (aperture) meta.aperture = round(aperture, 1);
  const taken = dateOf(
    string(exif, 0x9003) ?? string(ifd0, 0x9003) ?? string(ifd0, 0x0132),
  );
  if (taken) meta.taken = taken;
  const latitude = degreesOf(tiff, gps.get(2), string(gps, 1));
  const longitude = degreesOf(tiff, gps.get(4), string(gps, 3));
  if (latitude !== undefined && longitude !== undefined) {
    meta.gps = { latitude, longitude };
  }
  const caption = string(ifd0, 0x010e);
  if (caption) meta.caption = caption;
  const creator = string(ifd0, 0x013b);
  if (creator) meta.creator = creator;
  const copyright = string(ifd0, 0x8298);
  if (copyright) meta.copyright = copyright;
  return meta;
}

// IPTC (IIM records in Photoshop's image resources).

/** What IPTC records say: title, caption, creator, copyright, keywords. */
export function readIptc(bytes: Uint8Array): FileMetadata {
  const meta: FileMetadata = {};
  const keywords: string[] = [];
  for (let at = 0; at + 5 <= bytes.length; ) {
    if (bytes[at] !== 0x1c) {
      at++;
      continue;
    }
    const record = bytes[at + 1];
    const dataset = bytes[at + 2];
    const length = (bytes[at + 3] << 8) | bytes[at + 4];
    if (length & 0x8000) break; // An extended length: not for text.
    const value = textOf(bytes.subarray(at + 5, at + 5 + length));
    at += 5 + length;
    if (record !== 2 || !value) continue;
    if (dataset === 5) meta.title = value;
    else if (dataset === 120) meta.caption = value;
    else if (dataset === 80) meta.creator ??= value;
    else if (dataset === 116) meta.copyright = value;
    else if (dataset === 25) keywords.push(value);
  }
  if (keywords.length) meta.keywords = keywords;
  return meta;
}

/** The IPTC block among Photoshop's image resources (8BIM 0x0404). */
function iptcIn(bytes: Uint8Array): Uint8Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 0; at + 12 <= bytes.length; ) {
    if (!startsWith(bytes, at, '8BIM')) return null;
    const id = view.getUint16(at + 4);
    const nameLength = bytes[at + 6];
    const name = 1 + nameLength + ((1 + nameLength) % 2);
    const sizeAt = at + 6 + name;
    if (sizeAt + 4 > bytes.length) return null;
    const size = view.getUint32(sizeAt);
    const data = sizeAt + 4;
    if (id === 0x0404) return bytes.subarray(data, data + size);
    at = data + size + (size % 2);
  }
  return null;
}

// XMP.

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

const unescapeXml = (text: string) =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&(\w+);/g, (all, name: string) => ENTITIES[name] ?? all);

/** The `rdf:li` texts of a property, or its own text. */
function xmpValues(xml: string, property: string): string[] {
  const element = xml.match(
    new RegExp(`<${property}(?:\\s[^>]*)?>([\\s\\S]*?)</${property}>`),
  );
  if (!element) {
    const attribute = xml.match(new RegExp(`\\s${property}="([^"]*)"`));
    return attribute ? [unescapeXml(attribute[1]).trim()].filter(Boolean) : [];
  }
  const items = [
    ...element[1].matchAll(/<rdf:li(?:\s[^>]*)?>([\s\S]*?)<\/rdf:li>/g),
  ];
  const texts = items.length
    ? items.map((item) => item[1])
    : [element[1].replace(/<[^>]*>/g, '')];
  return texts.map((text) => unescapeXml(text).trim()).filter(Boolean);
}

/** What an XMP packet says: title, caption, creator, copyright, keywords. */
export function readXmp(xml: string): FileMetadata {
  const meta: FileMetadata = {};
  const [title] = xmpValues(xml, 'dc:title');
  if (title) meta.title = title;
  const [caption] = xmpValues(xml, 'dc:description');
  if (caption) meta.caption = caption;
  const creators = xmpValues(xml, 'dc:creator');
  if (creators.length) meta.creator = creators.join(', ');
  const [rights] = xmpValues(xml, 'dc:rights');
  if (rights) meta.copyright = rights;
  const keywords = xmpValues(xml, 'dc:subject');
  if (keywords.length) meta.keywords = keywords;
  return meta;
}

// Containers.

type Blocks = { exif?: Uint8Array; iptc?: Uint8Array; xmp?: string };

const isTiff = (bytes: Uint8Array) =>
  ['II*\0', 'MM\0*', 'IIRO', 'IIRS', 'MMOR'].some((head) =>
    startsWith(bytes, 0, head),
  );

/** A TIFF or a raw file built on it: its directories, and the XMP they name. */
function tiffBlocks(bytes: Uint8Array): Blocks {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tiff: Tiff = { view, little: bytes[0] === 0x49 };
  const xmp = readIfd(tiff, view.getUint32(4, tiff.little)).get(0x02bc);
  return {
    exif: bytes,
    ...(xmp
      ? { xmp: utf8.decode(bytes.subarray(xmp.at, xmp.at + xmp.count)) }
      : {}),
  };
}

/** Canon's box of what its CR3 says, by its id. */
const CANON = '\x85\xc0\xb6\x87\x82\x0f\x11\xe0';

/** What a Canon CR3 says: its directories, each a small TIFF in a box of its own. */
function readCanon(bytes: Uint8Array): FileMetadata {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let meta: FileMetadata = {};
  const walk = (from: number, to: number) => {
    for (let at = from; at + 8 <= to; ) {
      const length = view.getUint32(at);
      if (length < 8) return;
      const end = Math.min(to, at + length);
      const type = latin1.decode(bytes.subarray(at + 4, at + 8));
      if (type === 'moov') walk(at + 8, end);
      else if (type === 'uuid' && startsWith(bytes, at + 8, CANON)) {
        walk(at + 24, end);
      } else if (type === 'CMT1' || type === 'CMT2' || type === 'CMT4') {
        const as =
          type === 'CMT2' ? 'exif' : type === 'CMT4' ? 'gps' : undefined;
        const said = safely(() => readExif(bytes.subarray(at + 8, end), as));
        meta = { ...meta, ...said };
      }
      at += length;
    }
  };
  walk(0, bytes.length);
  return meta;
}

function jpegBlocks(bytes: Uint8Array): Blocks {
  const blocks: Blocks = {};
  for (let at = 2; at + 4 <= bytes.length; ) {
    if (bytes[at] !== 0xff) break;
    const marker = bytes[at + 1];
    // Markers with no length, and the picture's start: the rest is pixels.
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) break;
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    const data = bytes.subarray(at + 4, at + 2 + length);
    if (marker === 0xe1 && startsWith(data, 0, 'Exif\0\0')) {
      blocks.exif ??= data.subarray(6);
    } else if (
      marker === 0xe1 &&
      startsWith(data, 0, 'http://ns.adobe.com/xap/1.0/\0')
    ) {
      blocks.xmp ??= utf8.decode(data.subarray(29));
    } else if (marker === 0xed && startsWith(data, 0, 'Photoshop 3.0\0')) {
      blocks.iptc ??= iptcIn(data.subarray(14)) ?? undefined;
    }
    at += 2 + length;
  }
  return blocks;
}

function pngBlocks(bytes: Uint8Array): Blocks {
  const blocks: Blocks = {};
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 8; at + 8 <= bytes.length; ) {
    const length = view.getUint32(at);
    const type = latin1.decode(bytes.subarray(at + 4, at + 8));
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'eXIf') blocks.exif ??= data;
    else if (type === 'iTXt' && startsWith(data, 0, 'XML:com.adobe.xmp\0')) {
      // Keyword, compression flag and method, language and translated keyword.
      let text = 18 + 2;
      for (let nul = 0; nul < 2 && text < data.length; text++) {
        if (data[text] === 0) nul++;
      }
      if (data[18] === 0) blocks.xmp ??= utf8.decode(data.subarray(text));
    } else if (type === 'IEND' || type === 'IDAT') break;
    at += 12 + length;
  }
  return blocks;
}

function webpBlocks(bytes: Uint8Array): Blocks {
  const blocks: Blocks = {};
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 12; at + 8 <= bytes.length; ) {
    const type = latin1.decode(bytes.subarray(at, at + 4));
    const length = view.getUint32(at + 4, true);
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'EXIF') {
      blocks.exif ??= startsWith(data, 0, 'Exif\0\0') ? data.subarray(6) : data;
    } else if (type === 'XMP ') blocks.xmp ??= utf8.decode(data);
    at += 8 + length + (length % 2);
  }
  return blocks;
}

/** HEIC and the rest: the first Exif block and XMP packet anywhere in it. */
function foundBlocks(bytes: Uint8Array): Blocks {
  const blocks: Blocks = {};
  for (let at = indexOf(bytes, 'Exif\0\0'); at >= 0; ) {
    const tiff = at + 6;
    if (startsWith(bytes, tiff, 'II*\0') || startsWith(bytes, tiff, 'MM\0*')) {
      blocks.exif = bytes.subarray(tiff);
      break;
    }
    at = indexOf(bytes, 'Exif\0\0', at + 1);
  }
  const xmp = indexOf(bytes, '<x:xmpmeta');
  if (xmp >= 0) {
    const end = indexOf(bytes, '</x:xmpmeta>', xmp);
    if (end > xmp) blocks.xmp = utf8.decode(bytes.subarray(xmp, end + 12));
  }
  return blocks;
}

/** What a file's bytes say about it; nothing when it says nothing we read. */
export function readFileMetadata(bytes: Uint8Array): FileMetadata {
  let blocks: Blocks;
  if (bytes[0] === 0xff && bytes[1] === 0xd8) blocks = jpegBlocks(bytes);
  else if (startsWith(bytes, 0, '\x89PNG')) blocks = pngBlocks(bytes);
  else if (startsWith(bytes, 0, 'RIFF') && startsWith(bytes, 8, 'WEBP')) {
    blocks = webpBlocks(bytes);
  } else if (isTiff(bytes)) blocks = tiffBlocks(bytes);
  else blocks = foundBlocks(bytes);
  // The words: XMP over IPTC over EXIF, as Lightroom reads them.
  const meta: FileMetadata = {
    ...(startsWith(bytes, 4, 'ftypcrx ') ? readCanon(bytes) : {}),
    ...(blocks.exif ? safely(() => readExif(blocks.exif as Uint8Array)) : {}),
    ...(blocks.iptc ? safely(() => readIptc(blocks.iptc as Uint8Array)) : {}),
    ...(blocks.xmp ? safely(() => readXmp(blocks.xmp as string)) : {}),
  };
  return meta;
}

function safely(read: () => FileMetadata): FileMetadata {
  try {
    return read();
  } catch {
    // A damaged block says nothing.
    return {};
  }
}

/** Where a file's metadata may be: its start (a camera writes it first). */
const READ_BYTES = 4 * 1024 * 1024;

/** What a file says about itself; nothing when it can't be read. */
export async function fileMetadata(file: Blob): Promise<FileMetadata> {
  try {
    const bytes = new Uint8Array(await file.slice(0, READ_BYTES).arrayBuffer());
    return readFileMetadata(bytes);
  } catch {
    return {};
  }
}
