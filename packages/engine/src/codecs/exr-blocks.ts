import { b44Decode } from './exr-b44';
import { dwaDecode } from './exr-dwa';
import { pizDecode } from './exr-piz';
import type { Inflate } from './tiff';

/*
 * One block of an OpenEXR file (a few scan lines, or a tile) uncompressed:
 * none, RLE, ZIPS and ZIP (the byte split and predictor), PIZ (wavelet and
 * Huffman, `exr-piz.ts`), PXR24 (floats cut to 24 bits, differences
 * zipped), B44 / B44A (`exr-b44.ts`) and DWAA / DWAB (lossy DCT,
 * `exr-dwa.ts`). Each gives the block as the file lays one out
 * uncompressed: line by line, each channel's samples in turn,
 * little-endian. Pure but for the inflate, which the caller gives.
 */

/**
 * A channel of a block: its pixel type (0 UINT, 1 HALF, 2 FLOAT), bytes a
 * sample, the perceptually linear flag (B44's, DWA's), and its name (DWA
 * compresses each channel by it).
 */
export type ExrBlockChannel = {
  type: number;
  size: number;
  linear: boolean;
  name?: string;
};

/** What a block holds: `lines` lines of `width` pixels of each channel. */
export type ExrBlock = {
  width: number;
  lines: number;
  channels: readonly ExrBlockChannel[];
};

/** Lines a scan-line block holds, by compression. */
export const EXR_LINES: Record<number, number> = {
  0: 1,
  1: 1,
  2: 1,
  3: 16,
  4: 32,
  5: 16,
  6: 32,
  7: 32,
  8: 32,
  9: 256,
};

/** The compressions not read (OpenEXR 3.4's and later), by name, to say which one a file has. */
export const EXR_UNREAD: Record<number, string> = {
  10: 'HTJ2K256',
  11: 'HTJ2K32',
  12: 'LJ2K',
  13: 'ZSTD',
};

/** OpenEXR's RLE: a negative count is that many bytes as they are, else count + 1 of the next byte. */
function rleDecode(packed: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let at = 0;
  let o = 0;
  while (at < packed.length) {
    const count = (packed[at++] << 24) >> 24;
    if (count < 0) {
      const n = -count;
      if (o + n > size || at + n > packed.length) {
        throw new Error('This OpenEXR file’s RLE runs past its lines.');
      }
      out.set(packed.subarray(at, at + n), o);
      at += n;
      o += n;
    } else {
      const n = count + 1;
      if (o + n > size || at >= packed.length) {
        throw new Error('This OpenEXR file’s RLE runs past its lines.');
      }
      out.fill(packed[at++], o, o + n);
      o += n;
    }
  }
  if (o !== size) throw new Error('This OpenEXR file’s lines are cut short.');
  return out;
}

/** Undoes ZIP's and RLE's predictor (each byte the step from the one before, + 128) and byte split. */
function unsplit(bytes: Uint8Array): Uint8Array {
  for (let i = 1; i < bytes.length; i++) {
    bytes[i] = (bytes[i - 1] + bytes[i] - 128) & 255;
  }
  const out = new Uint8Array(bytes.length);
  const half = (bytes.length + 1) >> 1;
  for (let i = 0; i < bytes.length; i++) {
    out[i] = bytes[(i & 1 ? half : 0) + (i >> 1)];
  }
  return out;
}

/** Bytes PXR24 keeps of a sample: UINT 4, HALF 2, FLOAT 3 (its top 24 bits). */
const PXR24_BYTES = [4, 2, 3];

/**
 * PXR24 (ImfPxr24Compressor), its zipped bytes inflated: in each line,
 * each channel's differences from the pixel before, a byte plane at a
 * time, high byte first; floats keep their top 24 bits.
 */
function pxr24Decode(inflated: Uint8Array, block: ExrBlock): Uint8Array {
  const { width, lines, channels } = block;
  const lineBytes = channels.reduce((sum, c) => sum + c.size * width, 0);
  const out = new Uint8Array(lines * lineBytes);
  const view = new DataView(out.buffer);
  let at = 0;
  let o = 0;
  for (let y = 0; y < lines; y++) {
    for (const channel of channels) {
      const planes = PXR24_BYTES[channel.type];
      const p0 = at;
      const p1 = at + width;
      const p2 = at + 2 * width;
      const p3 = at + 3 * width;
      at += planes * width;
      let pixel = 0;
      for (let x = 0; x < width; x++) {
        if (channel.type === 1) {
          pixel =
            (pixel + ((inflated[p0 + x] << 8) | inflated[p1 + x])) & 0xffff;
          view.setUint16(o, pixel, true);
          o += 2;
          continue;
        }
        const diff =
          channel.type === 0
            ? ((inflated[p0 + x] << 24) |
                (inflated[p1 + x] << 16) |
                (inflated[p2 + x] << 8) |
                inflated[p3 + x]) >>>
              0
            : ((inflated[p0 + x] << 24) |
                (inflated[p1 + x] << 16) |
                (inflated[p2 + x] << 8)) >>>
              0;
        pixel = (pixel + diff) >>> 0;
        view.setUint32(o, pixel, true);
        o += 4;
      }
    }
  }
  return out;
}

/** The bytes PXR24 inflates to for a block. */
const pxr24Size = ({ width, lines, channels }: ExrBlock) =>
  lines * channels.reduce((sum, c) => sum + PXR24_BYTES[c.type] * width, 0);

/**
 * A block uncompressed, as the file lays one out uncompressed (`expected`
 * bytes). A block stored no smaller than that is kept as it is, as
 * OpenEXR stores one that didn't shrink.
 */
export async function uncompressBlock(
  compression: number,
  packed: Uint8Array,
  block: ExrBlock,
  expected: number,
  inflate: Inflate,
): Promise<Uint8Array> {
  if (compression === 0 || packed.length >= expected) return packed;
  switch (compression) {
    case 1:
      return unsplit(rleDecode(packed, expected));
    case 2:
    case 3:
      return unsplit(await inflate(packed, expected));
    case 4:
      return pizDecode(packed, block);
    case 5: {
      const size = pxr24Size(block);
      const inflated = await inflate(packed, size);
      if (inflated.length !== size) {
        throw new Error('This OpenEXR file’s lines are cut short.');
      }
      return pxr24Decode(inflated, block);
    }
    case 6:
    case 7:
      return b44Decode(packed, block);
    case 8:
    case 9:
      return dwaDecode(packed, block, expected, inflate);
    default:
      throw new Error('This OpenEXR file’s compression is unknown.');
  }
}
