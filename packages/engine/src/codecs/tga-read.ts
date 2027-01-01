import type { FloatPicture } from './float-picture';

/*
 * Targa (TGA), which renderers and games hand over: color-mapped, RGB and
 * gray, packed or not, of 8, 15, 16, 24 and 32 bits, from whichever corner
 * it starts. Its first bytes say nothing of what it is, so its header is
 * looked at as a whole. Pure.
 */

const KINDS = [1, 2, 3, 9, 10, 11];
/** What a Targa of 2.0 and on ends with. */
const SIGNED = 'TRUEVISION-XFILE';
const HEADER = 18;

/** Whether these bytes start a Targa file: a header that makes sense as one. */
export function isTga(bytes: Uint8Array): boolean {
  if (bytes.length < HEADER) return false;
  const [, mapped, kind] = bytes;
  const deep = bytes[16];
  const width = bytes[12] | (bytes[13] << 8);
  const height = bytes[14] | (bytes[15] << 8);
  if (mapped > 1 || !KINDS.includes(kind) || !width || !height) return false;
  const base = kind & 7;
  // Only the turns and the alpha's bits are said here.
  if (bytes[17] & 0xc0 || (bytes[17] & 15) > 8) return false;
  if (base === 1) {
    return (
      mapped === 1 &&
      (deep === 8 || deep === 16) &&
      [15, 16, 24, 32].includes(bytes[7])
    );
  }
  if (base === 3) return deep === 8 || deep === 16;
  return [15, 16, 24, 32].includes(deep);
}

/** What the file's end says the alpha is: 0–2 none, 3 straight, 4 multiplied in; null when it says nothing. */
function alphaKind(bytes: Uint8Array): number | null {
  const at = bytes.length - 26;
  if (at < HEADER) return null;
  const signature = String.fromCharCode(...bytes.subarray(at + 8, at + 24));
  if (signature !== SIGNED) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const more = view.getUint32(at, true);
  return more && more + 495 <= bytes.length ? bytes[more + 494] : null;
}

export function decodeTga(bytes: Uint8Array): FloatPicture {
  if (!isTga(bytes)) throw new Error('This is not a Targa file.');
  const word = (at: number) => bytes[at] | (bytes[at + 1] << 8);
  const kind = bytes[2];
  const base = kind & 7;
  const width = word(12);
  const height = word(14);
  const size = bytes[16] > 8 ? Math.ceil(bytes[16] / 8) : 1;
  const count = width * height;
  let at = HEADER + bytes[0];

  const first = word(3);
  const entries = bytes[1] ? word(5) : 0;
  const entrySize = Math.ceil(bytes[7] / 8);
  const map = bytes.subarray(at, at + entries * entrySize);
  at += entries * entrySize;

  // The pixels as the file has them, one after another.
  let raw: Uint8Array;
  if (kind < 8) {
    raw = bytes.subarray(at, at + count * size);
  } else {
    raw = new Uint8Array(count * size);
    let to = 0;
    while (to < raw.length && at < bytes.length) {
      const head = bytes[at++];
      const length = ((head & 127) + 1) * size;
      if (head & 128) {
        for (let i = 0; i < length && to < raw.length; i++) {
          raw[to++] = bytes[at + (i % size)];
        }
        at += size;
      } else {
        raw.set(bytes.subarray(at, at + Math.min(length, raw.length - to)), to);
        to += length;
        at += length;
      }
    }
    if (to < raw.length) throw new Error('This Targa file ends too early.');
  }
  if (raw.length < count * size) {
    throw new Error('This Targa file ends too early.');
  }

  const depth = base === 1 ? bytes[7] : bytes[16];
  const attributes = bytes[17] & 15;
  const told = alphaKind(bytes);
  const hasAlpha =
    (depth === 32 || (depth === 16 && base !== 3)) &&
    (told === null ? attributes > 0 : told >= 3);
  const data = new Float32Array(count * 4);
  /** One color, from `of` at `i`, into `data` at `out`. */
  const color = (of: Uint8Array, i: number, out: number) => {
    if (depth === 15 || depth === 16) {
      const value = of[i] | (of[i + 1] << 8);
      data[out] = ((value >> 10) & 31) / 31;
      data[out + 1] = ((value >> 5) & 31) / 31;
      data[out + 2] = (value & 31) / 31;
      data[out + 3] = hasAlpha ? value >> 15 : 1;
      return;
    }
    data[out] = of[i + 2] / 255;
    data[out + 1] = of[i + 1] / 255;
    data[out + 2] = of[i] / 255;
    data[out + 3] = hasAlpha ? of[i + 3] / 255 : 1;
  };
  const fromRight = !!(bytes[17] & 16);
  const fromTop = !!(bytes[17] & 32);
  for (let n = 0; n < count; n++) {
    const column = n % width;
    const row = (n - column) / width;
    const x = fromRight ? width - 1 - column : column;
    const y = fromTop ? row : height - 1 - row;
    const out = (y * width + x) * 4;
    const i = n * size;
    if (base === 1) {
      const entry = (size === 2 ? raw[i] | (raw[i + 1] << 8) : raw[i]) - first;
      if (entry >= 0 && entry < entries) color(map, entry * entrySize, out);
      else data[out + 3] = 1;
    } else if (base === 3) {
      // Gray of 16 bits is 8 of gray and 8 of alpha.
      data.fill(raw[i] / 255, out, out + 3);
      data[out + 3] = size === 2 ? raw[i + 1] / 255 : 1;
    } else color(raw, i, out);
  }
  if (told === 4) {
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      for (let c = 0; c < 3 && alpha; c++) {
        data[i + c] = Math.min(1, data[i + c] / alpha);
      }
    }
  }
  // Many say there is alpha and leave it empty: nothing would show.
  let seen = false;
  for (let i = 3; i < data.length && !seen; i += 4) seen = data[i] > 0;
  if (!seen) for (let i = 3; i < data.length; i += 4) data[i] = 1;
  return { width, height, data, bits: 8 };
}
