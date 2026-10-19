/*
 * A picture file's resolution, as Photoshop writes its Image Size: how
 * many pixels make an inch when it is printed or placed. A JPEG's JFIF
 * header and a PNG's pHYs chunk say it; the pixels stay as they are.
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

/** A JPEG's or PNG's bytes saying it is `ppi` pixels an inch; others as they are. */
export function withDensity(bytes: Bytes, type: string, ppi: number): Bytes {
  if (!(ppi > 0)) return bytes;
  if (type === 'image/jpeg') return jpegDensity(bytes, ppi);
  if (type === 'image/png') return pngDensity(bytes, ppi);
  return bytes;
}

/** The pixels an inch a JPEG or PNG says, or null when it says none. */
export function densityOf(bytes: Uint8Array): number | null {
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
