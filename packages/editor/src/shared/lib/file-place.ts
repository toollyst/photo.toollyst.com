import { crc32Of, createZip, readZip } from './zip';

/*
 * A file with where it was taken blanked out, for an AI the person keeps
 * that from (Settings › AI; RT-172): the GPS of every EXIF block (JPEG
 * APP1, PNG eXIf, WebP EXIF, TIFF and raw files built on it, HEIC's and
 * AVIF's Exif item, a PSD's EXIF resource), the GPS and place names of
 * XMP, the place names of IPTC (JPEG's APP13, a PSD's resource), a video's
 * ISO 6709 location, and each of these in every file of a ZIP. Written
 * over where they are, the same length, so the rest of the file stays as
 * it was and still opens (a PNG chunk written over gets its CRC again; a
 * ZIP is made again of its files). What can't be written over where it is
 * is left out: a PNG's raw profiles (hex, often deflated) and deflated XMP,
 * chunks a reader skips. Only ever on a copy handed to that AI: the
 * person's file is never written.
 */

const latin1 = new TextDecoder('latin1');

const ascii = (text: string) =>
  Uint8Array.from(text, (char) => char.charCodeAt(0));

/** Every place `pattern` is in `bytes`, from `from`. */
function* findAll(bytes: Uint8Array, pattern: Uint8Array, from = 0) {
  for (let at = bytes.indexOf(pattern[0], from); at >= 0; ) {
    let whole = at + pattern.length <= bytes.length;
    for (let i = 1; whole && i < pattern.length; i++) {
      whole = bytes[at + i] === pattern[i];
    }
    if (whole) yield at;
    at = bytes.indexOf(pattern[0], at + 1);
  }
}

const SIZES: Record<number, number> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  6: 1,
  7: 1,
  8: 2,
  9: 4,
  10: 8,
  11: 4,
  12: 8,
};

/** Blanks the GPS IFD of the TIFF block at `start`: its values, its entries, the pointer to it. */
function blankGps(bytes: Uint8Array, start: number) {
  if (start + 8 > bytes.length) return;
  const view = new DataView(bytes.buffer, bytes.byteOffset + start);
  const length = view.byteLength;
  const order = view.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) return;
  const little = order === 0x4949;
  if (view.getUint16(2, little) !== 42) return;
  const ifd0 = view.getUint32(4, little);
  if (ifd0 < 8 || ifd0 + 2 > length) return;
  const count = view.getUint16(ifd0, little);
  for (let i = 0; i < count; i++) {
    const entry = ifd0 + 2 + i * 12;
    if (entry + 12 > length) return;
    if (view.getUint16(entry, little) !== 0x8825) continue;
    const gps = view.getUint32(entry + 8, little);
    view.setUint32(entry + 8, 0, little);
    if (gps < 8 || gps + 2 > length) return;
    const tags = view.getUint16(gps, little);
    for (let j = 0; j < tags; j++) {
      const at = gps + 2 + j * 12;
      if (at + 12 > length) break;
      const size =
        (SIZES[view.getUint16(at + 2, little)] ?? 1) *
        view.getUint32(at + 4, little);
      const value = view.getUint32(at + 8, little);
      if (size > 4 && value + size <= length) {
        bytes.fill(0, start + value, start + value + size);
      }
    }
    bytes.fill(0, start + gps, start + Math.min(length, gps + 2 + tags * 12));
    return;
  }
}

/** XMP properties that say where: GPS, and the place's names. */
const XMP_PLACE =
  '(?:exif|exifEX):GPS\\w*|photoshop:(?:City|State|Country)|Iptc4xmpCore:(?:Location|CountryCode)|Iptc4xmpExt:(?:LocationCreated|LocationShown|City|CountryName|CountryCode|ProvinceState|Sublocation|WorldRegion|GPS\\w*)';

/** Blanks XMP's place properties in `text` (a byte each) into `bytes`. */
function blankXmp(bytes: Uint8Array, text: string) {
  const spaces = (from: number, to: number) => bytes.fill(0x20, from, to);
  // As attributes: the value between its quotes.
  for (const match of text.matchAll(
    new RegExp(`\\s(?:${XMP_PLACE})\\s*=\\s*("[^"]*"|'[^']*')`, 'g'),
  )) {
    const end = (match.index ?? 0) + match[0].length - 1;
    spaces(end - match[1].length + 2, end);
  }
  // As elements: everything inside, structures too.
  for (const match of text.matchAll(
    new RegExp(`<(${XMP_PLACE})(?:\\s[^>]*)?>([\\s\\S]*?)</\\1\\s*>`, 'g'),
  )) {
    const from = (match.index ?? 0) + match[0].indexOf('>') + 1;
    spaces(from, from + match[2].length);
  }
}

/**
 * IPTC datasets that name a place: content location code and name, city,
 * sublocation, province, country code and name.
 */
const IPTC_PLACE = new Set([26, 27, 90, 92, 95, 100, 101]);

/** Blanks the place records of the IPTC block from `start` to `end`. */
function blankIptcRecords(bytes: Uint8Array, start: number, end: number) {
  for (let at = start; at + 5 <= end; ) {
    if (bytes[at] !== 0x1c) {
      at++;
      continue;
    }
    const length = (bytes[at + 3] << 8) | bytes[at + 4];
    if (length & 0x8000) break;
    if (bytes[at + 1] === 2 && IPTC_PLACE.has(bytes[at + 2])) {
      bytes.fill(0x20, at + 5, Math.min(end, at + 5 + length));
    }
    at += 5 + length;
  }
}

/**
 * The Photoshop image resource at `at` ("8BIM", its id, a padded Pascal
 * name, its size): its id, where its data is and where the next one
 * starts; null when there is none within `end`.
 */
function resourceAt(bytes: Uint8Array, at: number, end: number) {
  if (at + 12 > end || latin1.decode(bytes.subarray(at, at + 4)) !== '8BIM') {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const name = bytes[at + 6];
  const sizeAt = at + 6 + 1 + name + ((1 + name) % 2);
  if (sizeAt + 4 > end) return null;
  const size = view.getUint32(sizeAt);
  const data = sizeAt + 4;
  return {
    id: view.getUint16(at + 4),
    data,
    end: Math.min(end, data + size),
    next: data + size + (size % 2),
  };
}

/** Blanks IPTC's place records in the Photoshop block at `start` (JPEG's APP13). */
function blankIptc(bytes: Uint8Array, start: number, end: number) {
  for (const at of findAll(bytes.subarray(start, end), ascii('8BIM'))) {
    const resource = resourceAt(bytes, start + at, end);
    if (resource?.id === 0x0404) {
      blankIptcRecords(bytes, resource.data, resource.end);
    }
  }
}

/**
 * A PSD's own image resources: IPTC (1028) and EXIF (1058, 1059), whose
 * TIFF blocks start right at their data. Its XMP (1060) is a packet.
 */
function blankPsd(bytes: Uint8Array) {
  if (bytes.length < 34 || latin1.decode(bytes.subarray(0, 4)) !== '8BPS') {
    return;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const lengthAt = 30 + view.getUint32(26);
  if (lengthAt + 4 > bytes.length) return;
  const start = lengthAt + 4;
  const end = Math.min(bytes.length, start + view.getUint32(lengthAt));
  for (
    let resource = resourceAt(bytes, start, end);
    resource;
    resource = resourceAt(bytes, resource.next, end)
  ) {
    if (resource.id === 0x0404) {
      blankIptcRecords(bytes, resource.data, resource.end);
    }
    if (resource.id === 0x0422 || resource.id === 0x0423) {
      blankGps(bytes, resource.data);
    }
  }
}

/** PNG chunks that may hold a place: EXIF and text (XMP). */
const PNG_CHUNKS = ['eXIf', 'iTXt', 'tEXt', 'zTXt'].map(ascii);

/**
 * Every PNG chunk written over (a PNG's, or one in a file inside another)
 * gets the CRC of what it now holds: a reader may refuse a chunk whose CRC
 * is wrong. Only chunks whose CRC was right are taken as chunks.
 */
function resealPngChunks(bytes: Uint8Array, given: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  for (const type of PNG_CHUNKS) {
    for (const at of findAll(given, type)) {
      if (at < 4) continue;
      const end = at + 4 + view.getUint32(at - 4);
      if (end + 4 > bytes.length) continue;
      const was = given.subarray(at, end);
      if (crc32Of(was) !== view.getUint32(end)) continue;
      const now = bytes.subarray(at, end);
      if (now.some((byte, i) => byte !== was[i])) {
        view.setUint32(end, crc32Of(now));
      }
    }
  }
}

const PNG_SIGNATURE = [0x89, ...ascii('PNG\r\n\x1a\n')];

/**
 * Whether a PNG text chunk holds what can't be blanked where it is: a raw
 * profile (ImageMagick's "Raw profile type exif", "… xmp", "… iptc":
 * hex, and deflated in zTXt or iTXt) or deflated XMP. Told by its keyword,
 * which is never compressed, so nothing deflated is ever read or trusted.
 */
function heldUnreadable(type: string, data: Uint8Array) {
  if (type !== 'tEXt' && type !== 'zTXt' && type !== 'iTXt') return false;
  const end = data.indexOf(0);
  if (end < 0) return false;
  const keyword = latin1.decode(data.subarray(0, end));
  if (/^raw profile type /i.test(keyword)) return true;
  if (keyword !== 'XML:com.adobe.xmp') return false;
  return type === 'zTXt' || (type === 'iTXt' && data[end + 1] === 1);
}

/**
 * A PNG without the text chunks `heldUnreadable` names: a reader skips a
 * missing text chunk, so the PNG opens as before. Every other chunk stays
 * as it was; a file that isn't a PNG, or has none, is returned as it is.
 */
function withoutUnreadableText(bytes: Uint8Array): Uint8Array {
  if (PNG_SIGNATURE.some((byte, i) => bytes[i] !== byte)) return bytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let dropped = false;
  let at = 8;
  while (at + 12 <= bytes.length) {
    const next = at + 12 + view.getUint32(at);
    if (next > bytes.length) break;
    const type = latin1.decode(bytes.subarray(at + 4, at + 8));
    if (heldUnreadable(type, bytes.subarray(at + 8, next - 4))) dropped = true;
    else kept.push(bytes.subarray(at, next));
    at = next;
  }
  if (!dropped) return bytes;
  kept.push(bytes.subarray(at));
  const out = new Uint8Array(kept.reduce((sum, part) => sum + part.length, 0));
  let to = 0;
  for (const part of kept) {
    out.set(part, to);
    to += part.length;
  }
  return out;
}

/** ISO 6709, as a video keeps where it was made: "+37.5665+126.9780+012.3/". */
const ISO_6709 =
  /[+-]\d{2}(?:\.\d+)?[+-]\d{3}(?:\.\d+)?(?:[+-]\d+(?:\.\d+)?)?\//g;

/**
 * The bytes with where they were taken blanked out, the same length but
 * for a PNG's raw profiles and deflated XMP, which are left out; the same
 * bytes when they say nothing of it.
 */
export function bytesWithoutPlace(given: Uint8Array): Uint8Array {
  const bytes = given.slice();
  // A TIFF, a DNG or a raw file built on one: its own IFD0.
  blankGps(bytes, 0);
  // EXIF blocks wherever they are: JPEG's APP1, HEIC's item, WebP's chunk.
  for (const at of findAll(bytes, ascii('Exif\0\0'))) blankGps(bytes, at + 6);
  // PNG's eXIf and WebP's EXIF chunk may start straight with the TIFF header.
  for (const at of findAll(bytes, ascii('eXIf'))) blankGps(bytes, at + 4);
  for (const at of findAll(bytes, ascii('EXIF'))) blankGps(bytes, at + 8);
  // HEIC's and AVIF's Exif item may too, after its offset of 0.
  if (latin1.decode(bytes.subarray(4, 8)) === 'ftyp') {
    for (const header of ['\0\0\0\0II*\0', '\0\0\0\0MM\0*']) {
      for (const at of findAll(bytes, ascii(header))) blankGps(bytes, at + 4);
    }
  }
  blankPsd(bytes);
  // Only the packets are read as text: the rest may be a large picture.
  const close = ascii('</x:xmpmeta>');
  for (const at of findAll(bytes, ascii('<x:xmpmeta'))) {
    const end = findAll(bytes, close, at).next().value;
    if (end === undefined) break;
    const packet = bytes.subarray(at, end);
    blankXmp(packet, latin1.decode(packet));
  }
  for (const at of findAll(bytes, ascii('Photoshop 3.0\0'))) {
    blankIptc(bytes, at + 14, Math.min(bytes.length, at + 14 + 0x10000));
  }
  resealPngChunks(bytes, given);
  return withoutUnreadableText(bytes);
}

/**
 * A video's bytes without its ISO 6709 location (QuickTime's ©xyz, Apple's
 * location key), looked for in its movie box (`moov`), not its pictures.
 */
function videoWithoutPlace(given: Uint8Array): Uint8Array {
  const bytes = given.slice();
  const view = new DataView(bytes.buffer);
  for (let at = 0; at + 8 <= bytes.length; ) {
    let size = view.getUint32(at);
    let head = 8;
    if (size === 1 && at + 16 <= bytes.length) {
      size = Number(view.getBigUint64(at + 8));
      head = 16;
    } else if (size === 0) size = bytes.length - at;
    if (size < head) break;
    const end = Math.min(bytes.length, at + size);
    if (latin1.decode(bytes.subarray(at + 4, at + 8)) === 'moov') {
      const box = bytes.subarray(at, end);
      for (const match of latin1.decode(box).matchAll(ISO_6709)) {
        const from = match.index ?? 0;
        box.fill(0x20, from, from + match[0].length);
      }
    }
    at = end;
  }
  return bytes;
}

/** A file's type in a ZIP, as far as blanking it goes, by its name. */
const typeByName = (name: string) =>
  /\.(?:mp4|m4v|mov)$/i.test(name)
    ? 'video/mp4'
    : /\.zip$/i.test(name)
      ? 'application/zip'
      : '';

/**
 * A file as `bytesWithoutPlace` makes it, of the same type: a video
 * without its location, a ZIP made again of its files so blanked.
 */
export async function fileWithoutPlace(file: Blob): Promise<Blob> {
  if (file.type === 'application/zip') {
    const files = [...(await readZip(file))];
    return createZip(
      await Promise.all(
        files.map(async ([name, blob]) => ({
          name,
          blob: await fileWithoutPlace(
            new Blob([blob], { type: typeByName(name) }),
          ),
        })),
      ),
    );
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const video = file.type.startsWith('video/');
  return new Blob(
    [
      (video
        ? videoWithoutPlace(bytes)
        : bytesWithoutPlace(bytes)) as Uint8Array<ArrayBuffer>,
    ],
    { type: file.type },
  );
}
