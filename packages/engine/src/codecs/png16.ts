import { chunkBytes } from './apng';
import { type Deflate, deflate } from './deflate';
import { type FloatPicture, isOpaque, sample16 } from './float-picture';
import { iccpChunk } from './icc-embed';

/*
 * A 16-bit PNG of the float picture, as Photoshop saves a 16 Bits/Channel
 * document: RGB, or RGBA when any pixel is see-through (straight alpha, as
 * PNG keeps it), each sample cut to 0–1 and written as 0–65535 big-endian;
 * the color profile as an iCCP chunk when one is given (else the numbers
 * are sRGB's, which is what a PNG without one means). Every row is filtered
 * with Paeth, which suits photos and smooth art best of PNG's five, then
 * the whole deflated (zlib) into IDAT chunks of at most 1 MB. Pure but for
 * the platform's CompressionStream, here or where `pack` runs it (the
 * render worker's file workers).
 */

export type Png16Options = {
  /** The ICC profile the samples are in, embedded as iCCP. */
  icc?: Uint8Array;
  /** The profile's name in the chunk. */
  iccName?: string;
};

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
/** The most bytes an IDAT chunk takes here. */
const IDAT = 1 << 20;

/** The PNG's rows: each its filter byte (4, Paeth) and the samples filtered. */
function filteredRows(picture: FloatPicture, channels: number): Uint8Array {
  const { data, width, height } = picture;
  const step = channels * 2;
  const rowBytes = width * step;
  const out = new Uint8Array((rowBytes + 1) * height);
  let above = new Uint8Array(rowBytes);
  let row = new Uint8Array(rowBytes);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < channels; c++) {
        const v = sample16(data[(y * width + x) * 4 + c]);
        const at = x * step + c * 2;
        row[at] = v >> 8;
        row[at + 1] = v & 255;
      }
    }
    const start = y * (rowBytes + 1);
    out[start] = 4;
    for (let i = 0; i < rowBytes; i++) {
      const a = i >= step ? row[i - step] : 0;
      const b = above[i];
      const c = i >= step ? above[i - step] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      const predicted = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      out[start + 1 + i] = (row[i] - predicted) & 255;
    }
    [above, row] = [row, above];
  }
  return out;
}

/** The float picture as a 16-bit PNG, its one zlib stream made by `pack`. */
export async function encodePng16(
  picture: FloatPicture,
  options: Png16Options = {},
  pack: Deflate = deflate,
): Promise<Uint8Array> {
  const { width, height } = picture;
  const channels = isOpaque(picture) ? 3 : 4;
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  // 16 bits a sample, color type 2 (RGB) or 6 (RGBA); deflate, filters, no interlace.
  header.set([16, channels === 4 ? 6 : 2, 0, 0, 0], 8);
  const compressed = await pack(filteredRows(picture, channels));
  const parts: Uint8Array[] = [
    Uint8Array.from(SIGNATURE),
    chunkBytes('IHDR', header),
  ];
  if (options.icc) {
    parts.push(iccpChunk(options.icc, options.iccName ?? 'ICC profile'));
  }
  for (let at = 0; at < compressed.length; at += IDAT) {
    parts.push(chunkBytes('IDAT', compressed.subarray(at, at + IDAT)));
  }
  parts.push(chunkBytes('IEND', new Uint8Array(0)));
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
