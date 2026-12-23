/*
 * A picture file's resolution, as Photoshop writes its Image Size: how
 * many pixels make an inch when it is printed or placed. A JPEG's JFIF
 * header, a PNG's pHYs chunk and a TIFF's resolution tags say it; the
 * pixels stay as they are (a TIFF's compressed strips too).
 * A PNG and a TIFF are changed where they say it, only those bytes read, so
 * a file of any size is never in one buffer. Pure.
 */

import { chunkBytes, pngChunks } from './apng';
import { RATIONAL, SHORT } from './tiff-file';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

type Bytes = Uint8Array<ArrayBuffer>;
const INCH = 0.0254;

/** A JPEG's bytes saying `ppi`: its JFIF header set, or one put after its start. */
function jpegDensity(bytes: Bytes, ppi: number): Bytes {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
  const dots = Math.max(1, Math.min(65535, Math.round(ppi)));
  const isJfif =
    bytes[2] === 0xff &&
    bytes[3] === 0xe0 &&
    String.fromCharCode(...bytes.subarray(6, 11)) === 'JFIF\0';
  if (isJfif) {
    const out = bytes.slice();
    // Units (1: per inch), then X and Y density.
    out[13] = 1;
    out[14] = dots >> 8;
    out[15] = dots & 255;
    out[16] = dots >> 8;
    out[17] = dots & 255;
    return out;
  }
  const app0 = Uint8Array.of(
    0xff,
    0xe0,
    0,
    16,
    ...[74, 70, 73, 70, 0],
    1,
    1,
    1,
    dots >> 8,
    dots & 255,
    dots >> 8,
    dots & 255,
    0,
    0,
  );
  const out = new Uint8Array(bytes.length + app0.length);
  out.set(bytes.subarray(0, 2));
  out.set(app0, 2);
  out.set(bytes.subarray(2), 2 + app0.length);
  return out;
}

/** `length` of the file's bytes from `at`, fewer past its end. */
const read = async (file: Blob, at: number, length: number): Promise<Bytes> =>
  new Uint8Array(await file.slice(at, at + length).arrayBuffer());

/** A PNG saying `ppi`: its pHYs chunk, before its pixels. Only the chunks' heads before them are read. */
async function pngDensity(file: Blob, ppi: number): Promise<Blob> {
  const start = await read(file, 0, 8);
  if (!SIGNATURE.every((b, i) => start[i] === b)) return file;
  const perMeter = Math.round(ppi / INCH);
  const data = new Uint8Array(9);
  const view = new DataView(data.buffer);
  view.setUint32(0, perMeter);
  view.setUint32(4, perMeter);
  data[8] = 1;
  const parts: BlobPart[] = [start];
  let at = 8;
  for (;;) {
    const head = await read(file, at, 8);
    if (head.length < 8) return file;
    const type = String.fromCharCode(...head.subarray(4));
    if (type === 'IDAT') break;
    const end = at + 12 + new DataView(head.buffer).getUint32(0);
    if (type !== 'pHYs') parts.push(file.slice(at, end));
    at = end;
  }
  parts.push(chunkBytes('pHYs', data) as Bytes, file.slice(at));
  return new Blob(parts, { type: file.type });
}

const TIFF_X = 282;
const TIFF_Y = 283;
const TIFF_UNIT = 296;

/** How a TIFF starts: its byte order, whether it is a BigTIFF, and where its directory is. */
function tiffStart(head: Uint8Array) {
  const little = head[0] === 0x49 && head[1] === 0x49;
  if ((!little && !(head[0] === 0x4d && head[1] === 0x4d)) || head.length < 8) {
    return null;
  }
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const version = view.getUint16(2, little);
  if (version === 42) {
    return { little, big: false, at: view.getUint32(4, little) };
  }
  if (version !== 43 || head.length < 16) return null;
  return { little, big: true, at: Number(view.getBigUint64(8, little)) };
}

type TiffStart = NonNullable<ReturnType<typeof tiffStart>>;

/** How many bytes a TIFF's directory's count takes, and each entry. */
const directoryShape = ({ big }: TiffStart) =>
  big ? { count: 8, entry: 20 } : { count: 2, entry: 12 };

/** How many entries, from the directory's first bytes. */
function entryCount({ little, big }: TiffStart, bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return big ? Number(view.getBigUint64(0, little)) : view.getUint16(0, little);
}

/** Where a TIFF keeps its resolution: the two rationals and their unit, as places in the file; null when it has none. */
function resolutionPlaces(start: TiffStart, entries: Uint8Array) {
  const { little, big, at } = start;
  const shape = directoryShape(start);
  const view = new DataView(
    entries.buffer,
    entries.byteOffset,
    entries.byteLength,
  );
  const places = new Map<number, { type: number; at: number }>();
  for (let from = 0; from < entries.length; from += shape.entry) {
    const type = view.getUint16(from + 2, little);
    const inline = at + shape.count + from + (big ? 12 : 8);
    places.set(view.getUint16(from, little), {
      type,
      // A rational is 8 bytes: in a BigTIFF's entry, elsewhere in a classic TIFF.
      at: type === RATIONAL && !big ? view.getUint32(from + 8, little) : inline,
    });
  }
  const x = places.get(TIFF_X);
  const y = places.get(TIFF_Y);
  const unit = places.get(TIFF_UNIT);
  if (x?.type !== RATIONAL) return null;
  return {
    x: x.at,
    y: y?.type === RATIONAL ? y.at : null,
    unit: unit?.type === SHORT ? unit.at : null,
  };
}

/**
 * A TIFF saying `ppi`: its X and Y resolution (rationals, where the file
 * keeps them) and their unit (inches) set in place; the strips or tiles
 * neither read nor changed. As it was when it has no resolution to set.
 */
async function tiffDensity(file: Blob, ppi: number): Promise<Blob> {
  const start = tiffStart(await read(file, 0, 16));
  if (!start) return file;
  const shape = directoryShape(start);
  const first = await read(file, start.at, shape.count);
  if (first.length < shape.count) return file;
  const length = entryCount(start, first) * shape.entry;
  if (start.at + shape.count + length > file.size) return file;
  const entries = await read(file, start.at + shape.count, length);
  const places = resolutionPlaces(start, entries);
  if (!places || places.y === null) return file;
  const { little } = start;
  // Whole pixels an inch as n / 1, else to a thousandth.
  const whole = Number.isInteger(ppi) && ppi <= 0xffffffff;
  const value = new Uint8Array(8);
  const view = new DataView(value.buffer);
  view.setUint32(0, whole ? ppi : Math.round(ppi * 1000), little);
  view.setUint32(4, whole ? 1 : 1000, little);
  const inches = new Uint8Array(2);
  new DataView(inches.buffer).setUint16(0, 2, little);
  const changes = new Map<number, Bytes>([
    [places.x, value],
    [places.y, value],
    ...(places.unit === null ? [] : [[places.unit, inches] as const]),
  ]);
  const parts: BlobPart[] = [];
  let at = 0;
  for (const [place, bytes] of [...changes].sort(([a], [b]) => a - b)) {
    if (place + bytes.length > file.size) return file;
    parts.push(file.slice(at, place), bytes);
    at = place + bytes.length;
  }
  parts.push(file.slice(at));
  return new Blob(parts, { type: file.type });
}

/** The pixels an inch a TIFF says, or null when it says none. */
function tiffDensityOf(bytes: Uint8Array, start: TiffStart): number | null {
  const shape = directoryShape(start);
  const from = start.at + shape.count;
  if (from > bytes.length) return null;
  const count = entryCount(start, bytes.subarray(start.at));
  const end = from + count * shape.entry;
  if (end > bytes.length) return null;
  const places = resolutionPlaces(start, bytes.subarray(from, end));
  if (!places || places.x + 8 > bytes.length) return null;
  const { little } = start;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const top = view.getUint32(places.x, little);
  const bottom = view.getUint32(places.x + 4, little);
  if (!bottom) return null;
  // 2 (inches) when not said; 3 centimetres; 1 none.
  const kind = places.unit === null ? 2 : view.getUint16(places.unit, little);
  const per = top / bottom;
  if (kind === 2) return Math.round(per * 1000) / 1000;
  if (kind === 3) return Math.round(per * 2.54 * 100) / 100;
  return null;
}

/**
 * A JPEG, PNG or TIFF saying it is `ppi` pixels an inch; any other file as
 * it is, not read. Of a PNG and a TIFF only what says it is read.
 */
export async function withDensity(
  file: Blob,
  ppi: number | undefined,
): Promise<Blob> {
  if (!ppi || !(ppi > 0)) return file;
  if (file.type === 'image/png') return pngDensity(file, ppi);
  if (file.type === 'image/tiff') return tiffDensity(file, ppi);
  if (file.type !== 'image/jpeg') return file;
  const bytes = new Uint8Array(await file.arrayBuffer());
  return new Blob([jpegDensity(bytes, ppi)], { type: file.type });
}

/** The pixels an inch a JPEG, PNG or TIFF says, or null when it says none. */
export function densityOf(bytes: Uint8Array): number | null {
  const start = tiffStart(bytes);
  if (start) return tiffDensityOf(bytes, start);
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    if (
      bytes[3] !== 0xe0 ||
      String.fromCharCode(...bytes.subarray(6, 11)) !== 'JFIF\0'
    ) {
      return null;
    }
    const x = (bytes[14] << 8) | bytes[15];
    if (bytes[13] === 1) return x;
    if (bytes[13] === 2) return Math.round(x * 2.54 * 100) / 100;
    return null;
  }
  if (!SIGNATURE.every((b, i) => bytes[i] === b)) return null;
  const chunk = pngChunks(bytes).find((each) => each.type === 'pHYs');
  if (chunk?.data[8] !== 1) return null;
  const view = new DataView(
    chunk.data.buffer,
    chunk.data.byteOffset,
    chunk.data.byteLength,
  );
  return Math.round(view.getUint32(0) * INCH * 100) / 100;
}
