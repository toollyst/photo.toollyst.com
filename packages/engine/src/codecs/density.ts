/*
 * A picture file's resolution, as Photoshop writes its Image Size: how
 * many pixels make an inch when it is printed or placed. A JPEG's JFIF
 * header, a PNG's pHYs chunk and a TIFF's resolution tags say it; the
 * pixels stay as they are (a TIFF's compressed strips too).
 * Pure, on the file's bytes.
 */

import { chunkBytes, pngChunks } from './apng';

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

/** A PNG's bytes saying `ppi`: its pHYs chunk, before its pixels. */
function pngDensity(bytes: Bytes, ppi: number): Bytes {
  if (!SIGNATURE.every((b, i) => bytes[i] === b)) return bytes;
  const perMeter = Math.round(ppi / INCH);
  const data = new Uint8Array(9);
  const view = new DataView(data.buffer);
  view.setUint32(0, perMeter);
  view.setUint32(4, perMeter);
  data[8] = 1;
  const parts: Uint8Array[] = [Uint8Array.from(SIGNATURE)];
  let placed = false;
  for (const chunk of pngChunks(bytes)) {
    if (chunk.type === 'pHYs') continue;
    if (!placed && chunk.type === 'IDAT') {
      parts.push(chunkBytes('pHYs', data));
      placed = true;
    }
    parts.push(chunkBytes(chunk.type, chunk.data));
  }
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const TIFF_X = 282;
const TIFF_Y = 283;
const TIFF_UNIT = 296;

/** A TIFF's first directory: its byte order and each entry's tag, type and where its value is. */
function tiffEntries(bytes: Uint8Array) {
  const little = bytes[0] === 0x49 && bytes[1] === 0x49;
  const big = bytes[0] === 0x4d && bytes[1] === 0x4d;
  if ((!little && !big) || bytes.length < 8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(2, little) !== 42) return null;
  const at = view.getUint32(4, little);
  if (at + 2 > bytes.length) return null;
  const count = view.getUint16(at, little);
  if (at + 2 + count * 12 > bytes.length) return null;
  const entries = new Map<number, { type: number; at: number }>();
  for (let k = 0; k < count; k++) {
    const entry = at + 2 + k * 12;
    entries.set(view.getUint16(entry, little), {
      type: view.getUint16(entry + 2, little),
      at: entry,
    });
  }
  return { view, little, entries };
}

/**
 * A TIFF's bytes saying `ppi`: its X and Y resolution (rationals, where the
 * file keeps them) and their unit (inches) set in place; the strips or
 * tiles untouched. As it was when it has no resolution to set.
 */
function tiffDensity(bytes: Bytes, ppi: number): Bytes {
  const read = tiffEntries(bytes);
  const x = read?.entries.get(TIFF_X);
  const y = read?.entries.get(TIFF_Y);
  if (!read || x?.type !== 5 || y?.type !== 5) return bytes;
  const out = bytes.slice();
  const view = new DataView(out.buffer);
  const { little } = read;
  // Whole pixels an inch as n / 1, else to a thousandth.
  const whole = Number.isInteger(ppi) && ppi <= 0xffffffff;
  const [top, bottom] = whole ? [ppi, 1] : [Math.round(ppi * 1000), 1000];
  for (const entry of [x, y]) {
    const value = read.view.getUint32(entry.at + 8, little);
    if (value + 8 > out.length) return bytes;
    view.setUint32(value, top, little);
    view.setUint32(value + 4, bottom, little);
  }
  const unit = read.entries.get(TIFF_UNIT);
  if (unit?.type === 3) view.setUint16(unit.at + 8, 2, little);
  return out;
}

/** The pixels an inch a TIFF says, or null when it says none. */
function tiffDensityOf(bytes: Uint8Array): number | null {
  const read = tiffEntries(bytes);
  const x = read?.entries.get(TIFF_X);
  if (!read || x?.type !== 5) return null;
  const { view, little } = read;
  const value = view.getUint32(x.at + 8, little);
  if (value + 8 > bytes.length) return null;
  const top = view.getUint32(value, little);
  const bottom = view.getUint32(value + 4, little);
  if (!bottom) return null;
  const unit = read.entries.get(TIFF_UNIT);
  // 2 (inches) when not said; 3 centimetres; 1 none.
  const kind = unit?.type === 3 ? view.getUint16(unit.at + 8, little) : 2;
  const per = top / bottom;
  if (kind === 2) return Math.round(per * 1000) / 1000;
  if (kind === 3) return Math.round(per * 2.54 * 100) / 100;
  return null;
}

/** A JPEG's, PNG's or TIFF's bytes saying it is `ppi` pixels an inch; others as they are. */
export function withDensity(bytes: Bytes, type: string, ppi: number): Bytes {
  if (!(ppi > 0)) return bytes;
  if (type === 'image/jpeg') return jpegDensity(bytes, ppi);
  if (type === 'image/png') return pngDensity(bytes, ppi);
  if (type === 'image/tiff') return tiffDensity(bytes, ppi);
  return bytes;
}

/** The pixels an inch a JPEG, PNG or TIFF says, or null when it says none. */
export function densityOf(bytes: Uint8Array): number | null {
  if (tiffEntries(bytes)) return tiffDensityOf(bytes);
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
