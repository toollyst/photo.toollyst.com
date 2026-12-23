import { chunkBytes } from './apng';
import { BlobParts } from './blob-parts';
import { type Deflater, platformDeflater, withStreams } from './deflate';
import {
  type BandLimits,
  eachBand,
  type FloatRows,
  partOf,
  rowsOf,
  rowsOpaque,
} from './float-bands';
import { type FloatPicture, sample16 } from './float-picture';
import { iccpChunk } from './icc-embed';

/*
 * A 16-bit PNG of the float picture, as Photoshop saves a 16 Bits/Channel
 * document: RGB, or RGBA when any pixel is see-through (straight alpha, as
 * PNG keeps it), each sample cut to 0–1 and written as 0–65535 big-endian;
 * the color profile as an iCCP chunk when one is given (else the numbers
 * are sRGB's, which is what a PNG without one means). Every row is filtered
 * with Paeth, which suits photos and smooth art best of PNG's five, then
 * the whole deflated (one zlib stream) into IDAT chunks of at most 1 MB. The
 * picture is read a band of rows at a time and the file is a Blob of parts,
 * so neither is whole in memory. Pure but for the platform's
 * CompressionStream, here or where `deflater` runs it (the render worker's
 * file workers).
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

/**
 * Filters a band's rows after those before it, each its filter byte (4,
 * Paeth) and the samples filtered. Keeps the last row for the next band.
 */
function paethRows(width: number, channels: number) {
  const step = channels * 2;
  const rowBytes = width * step;
  let above = new Uint8Array(rowBytes);
  let row = new Uint8Array(rowBytes);
  return (data: Float32Array, rows: number): Uint8Array => {
    const out = new Uint8Array((rowBytes + 1) * rows);
    for (let y = 0; y < rows; y++) {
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
  };
}

/** Cuts the zlib stream into IDAT chunks of `IDAT` bytes as it comes, the last what is left. */
class IdatChunks {
  private chunk = new Uint8Array(IDAT);
  private filled = 0;
  constructor(private readonly file: BlobParts) {}
  push(bytes: Uint8Array) {
    for (let at = 0; at < bytes.length; ) {
      const take = Math.min(IDAT - this.filled, bytes.length - at);
      this.chunk.set(bytes.subarray(at, at + take), this.filled);
      this.filled += take;
      at += take;
      if (this.filled === IDAT) this.end();
    }
  }
  end() {
    if (!this.filled) return;
    // `chunkBytes` copies it.
    this.file.push(chunkBytes('IDAT', this.chunk.subarray(0, this.filled)));
    this.filled = 0;
  }
}

/** The float picture as a 16-bit PNG, its one zlib stream made by `deflater`. */
export async function encodePng16(
  picture: FloatPicture | FloatRows,
  options: Png16Options = {},
  deflater: Deflater = platformDeflater,
  limits: BandLimits = {},
): Promise<Blob> {
  const source = rowsOf(picture);
  const { width, height } = source;
  const channels = (await rowsOpaque(source, limits)) ? 3 : 4;
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  // 16 bits a sample, color type 2 (RGB) or 6 (RGBA); deflate, filters, no interlace.
  header.set([16, channels === 4 ? 6 : 2, 0, 0, 0], 8);
  const file = new BlobParts(partOf(limits));
  file.push(Uint8Array.from(SIGNATURE));
  file.push(chunkBytes('IHDR', header));
  if (options.icc) {
    file.push(iccpChunk(options.icc, options.iccName ?? 'ICC profile'));
  }
  const filter = paethRows(width, channels);
  const chunks = new IdatChunks(file);
  await withStreams(1, deflater.open, async ([stream]) => {
    await eachBand(source, 1, limits, async (floats, _top, rows) => {
      chunks.push(await stream.push(filter(floats, rows)));
    });
    chunks.push(await stream.finish());
  });
  chunks.end();
  file.push(chunkBytes('IEND', new Uint8Array(0)));
  return new Blob(file.take(), { type: 'image/png' });
}
