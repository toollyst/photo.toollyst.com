import { deflateSync } from 'node:zlib';

export { keyShown } from './keys';

/*
 * Test images made in code, so no binary fixture is checked in: the web
 * and desktop E2E use the same ones (docs/repo-structure.md §3).
 */

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes: Buffer) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A solid-color PNG, with a white diagonal stripe unless `stripe` is off. */
export function makePng(
  width: number,
  height: number,
  { color = [220, 120, 60], stripe = true } = {},
) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // truecolor
  // Rows start as a copy of the background, then only the stripe is painted,
  // so a photo of tens of megapixels is made in a moment.
  const stride = 1 + width * 3;
  const background = Buffer.alloc(stride);
  for (let x = 0; x < width; x++) background.set(color, 1 + x * 3);
  const pixels = Buffer.alloc(stride * height);
  const half = stripe ? Math.max(2, width / 20) : 0;
  for (let y = 0; y < height; y++) {
    background.copy(pixels, y * stride);
    const from = Math.max(0, Math.floor(y - half) + 1);
    const to = Math.min(width, Math.ceil(y + half));
    if (from < to)
      pixels.fill(255, y * stride + 1 + from * 3, y * stride + 1 + to * 3);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A PNG whose every pixel `color` gives, `channels` bytes each. */
function coloredPng(
  width: number,
  height: number,
  channels: 3 | 4,
  color: (x: number, y: number) => readonly number[],
) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = channels === 4 ? 6 : 2;
  const stride = 1 + width * channels;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++)
      pixels.set(color(x, y), y * stride + 1 + x * channels);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A PNG whose every pixel `color` gives: a scene with detail to find. */
export const pixelPng = (
  width: number,
  height: number,
  color: (x: number, y: number) => readonly [number, number, number],
) => coloredPng(width, height, 3, color);

/** The same with how solid each pixel is, 0–255. */
export const clearPng = (
  width: number,
  height: number,
  color: (x: number, y: number) => readonly [number, number, number, number],
) => coloredPng(width, height, 4, color);

/** A 16-bit PNG whose every pixel `color` gives, 0–65535 per channel. */
export function deepPng(
  width: number,
  height: number,
  color: (x: number, y: number) => readonly [number, number, number],
) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 16;
  header[9] = 2;
  const stride = 1 + width * 6;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = color(x, y);
      const at = y * stride + 1 + x * 6;
      pixels.writeUInt16BE(r, at);
      pixels.writeUInt16BE(g, at + 2);
      pixels.writeUInt16BE(b, at + 4);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export type TestFile = { name: string; mimeType: string; buffer: Buffer };

export const photo = (
  name = 'photo.png',
  width = 320,
  height = 200,
): TestFile => ({
  name,
  mimeType: 'image/png',
  buffer: makePng(width, height),
});

/** A PNG of one flat color, e.g. a logo to place on `photo()`. */
export const solidPhoto = (
  name: string,
  width: number,
  height: number,
  color: [number, number, number],
): TestFile => ({
  name,
  mimeType: 'image/png',
  buffer: makePng(width, height, { color, stripe: false }),
});

/**
 * A HEIC file header (an ISO box with the `heic` brand). Browsers under test
 * can't decode it, so tests serve a stand-in decoder with `stubHeicDecoder`.
 */
export const heicPhoto = (name = 'IMG_0001.HEIC'): TestFile => {
  const box = Buffer.alloc(32);
  box.writeUInt32BE(24, 0);
  box.write('ftypheic', 4, 'ascii');
  box.write('mif1heic', 16, 'ascii');
  return { name, mimeType: 'image/heic', buffer: box };
};
