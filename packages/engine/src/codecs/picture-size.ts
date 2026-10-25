import type { Size } from '../core/types';

/*
 * A picture's size read from the start of its file, without decoding it:
 * PNG (IHDR), GIF (the logical screen), JPEG (the first start-of-frame)
 * and WebP (VP8, VP8L or VP8X). For what has only the bytes, as an
 * agent's picture does before the window draws it.
 */

const u16be = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];
const u16le = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8);
const u24le = (b: Uint8Array, at: number) =>
  b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);
const u32be = (b: Uint8Array, at: number) =>
  ((b[at] << 24) >>> 0) + ((b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]);
const text = (b: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...b.subarray(at, at + length));

/** The size of a PNG, GIF, JPEG or WebP; null for other bytes. */
export function pictureSize(bytes: Uint8Array): Size | null {
  const b = bytes;
  const sized = (width: number, height: number) =>
    width > 0 && height > 0 ? { width, height } : null;
  if (b.length >= 24 && b[0] === 0x89 && text(b, 1, 3) === 'PNG') {
    return sized(u32be(b, 16), u32be(b, 20));
  }
  if (b.length >= 10 && text(b, 0, 3) === 'GIF') {
    return sized(u16le(b, 6), u16le(b, 8));
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let at = 2;
    while (at + 9 < b.length) {
      if (b[at] !== 0xff) return null;
      const marker = b[at + 1];
      // Fill bytes before a marker.
      if (marker === 0xff) {
        at += 1;
        continue;
      }
      // Start of frame: baseline, progressive, lossless … (not DHT, JPG, DAC).
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc
      ) {
        return sized(u16be(b, at + 7), u16be(b, at + 5));
      }
      at += 2 + u16be(b, at + 2);
    }
    return null;
  }
  if (b.length >= 30 && text(b, 0, 4) === 'RIFF' && text(b, 8, 4) === 'WEBP') {
    const chunk = text(b, 12, 4);
    if (chunk === 'VP8X') return sized(u24le(b, 24) + 1, u24le(b, 27) + 1);
    if (chunk === 'VP8L' && b[20] === 0x2f) {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return sized((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    if (chunk === 'VP8 ') {
      return sized(u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff);
    }
  }
  return null;
}

/**
 * Bits a sample a PNG holds, from its header (16 for a 16-bit one, a
 * palette's 8); null for other bytes. The browser decodes it at 8; the
 * photo keeps what the file had (docs/high-bit-pipeline.md, P2).
 */
export function pngBits(bytes: Uint8Array): number | null {
  const b = bytes;
  if (b.length < 26 || b[0] !== 0x89 || text(b, 1, 3) !== 'PNG') return null;
  return b[25] === 3 ? 8 : b[24];
}
