/*
 * TIFF, the file Photoshop and Lightroom hand pictures over in: written
 * as one RGB(A) or CMYK(A) strip set, LZW with the horizontal predictor
 * (lossless, what Photoshop's "LZW" saves), its ICC profile embedded;
 * read from strips or tiles, either byte order, uncompressed, LZW,
 * PackBits or Deflate (the caller inflates), 8 or 16 bits, gray, RGB,
 * CMYK (shown through its embedded profile) or with alpha, the pixels
 * side by side. Pure: bytes in, straight RGBA bytes out; or, for the
 * 32-bit engine, at full precision as floats, 32-bit floating point (and
 * its predictor) too, and written from its float picture at 16 bits or
 * 32-bit float (`encodeDeepTiff`), read a band of rows at a time and the
 * file a Blob of parts. Classic TIFF and BigTIFF, both read; one is written
 * past 4 GiB only (`tiff-file.ts`).
 */

import { inkToRgb } from '../color/separation';
import { type Deflater, inflateAtMost, platformDeflater } from './deflate';
import {
  type BandLimits,
  eachBand,
  type FloatRows,
  rowsOf,
  rowsOpaque,
} from './float-bands';
import {
  curveInPlace,
  type FloatPicture,
  type FloatTransfer,
  linearSrgbIcc,
  inflate as platformInflate,
  predictFloatRow,
  sample16,
  undoFloatPredictor,
} from './float-picture';
import { packBitsDecode } from './packbits';
import {
  BYTES,
  LONG,
  LONG8,
  RATIONAL,
  SHORT,
  type TiffEntry,
  TiffPieces,
  tiffEnds,
} from './tiff-file';

/** The platform's inflate, held to `most` bytes when given. */
const boundedInflate: Inflate = (bytes, most) =>
  most === undefined ? platformInflate(bytes) : inflateAtMost(bytes, most);

export type Rgba = { data: Uint8ClampedArray; width: number; height: number };

/**
 * Inflates zlib bytes (Deflate-compressed TIFF): the caller's, e.g.
 * DecompressionStream. Never past `most` bytes when given (what the piece
 * holds: a few KB can't swell to gigabytes); throws past it.
 */
export type Inflate = (bytes: Uint8Array, most?: number) => Promise<Uint8Array>;

const TAG = {
  width: 256,
  height: 257,
  bits: 258,
  compression: 259,
  photometric: 262,
  stripOffsets: 273,
  samples: 277,
  rowsPerStrip: 278,
  stripBytes: 279,
  xResolution: 282,
  yResolution: 283,
  planar: 284,
  resolutionUnit: 296,
  predictor: 317,
  tileWidth: 322,
  tileLength: 323,
  tileOffsets: 324,
  tileBytes: 325,
  inkSet: 332,
  extraSamples: 338,
  sampleFormat: 339,
  icc: 34675,
} as const;

// --- LZW (TIFF's variant: MSB first, early change) ---

const CLEAR = 256;
const END = 257;

/** LZW-encodes `input` as TIFF does. */
export function lzwEncode(input: Uint8Array): Uint8Array {
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  let width = 9;
  const write = (code: number) => {
    buffer = (buffer << width) | code;
    bits += width;
    while (bits >= 8) {
      out.push((buffer >>> (bits - 8)) & 255);
      bits -= 8;
    }
    buffer &= (1 << bits) - 1;
  };
  let table = new Map<number, number>();
  let next = 258;
  write(CLEAR);
  if (!input.length) {
    write(END);
    if (bits > 0) out.push((buffer << (8 - bits)) & 255);
    return Uint8Array.from(out);
  }
  let prefix = input[0];
  for (let i = 1; i < input.length; i++) {
    const byte = input[i];
    const key = prefix * 256 + byte;
    const found = table.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    write(prefix);
    table.set(key, next++);
    // Early change: the reader widens one code before the table fills.
    if (next + 1 > 1 << width) {
      if (width < 12) width++;
    }
    if (next >= 4093) {
      write(CLEAR);
      table = new Map();
      next = 258;
      width = 9;
    }
    prefix = byte;
  }
  write(prefix);
  next++;
  if (next + 1 > 1 << width && width < 12) width++;
  write(END);
  if (bits > 0) out.push((buffer << (8 - bits)) & 255);
  return Uint8Array.from(out);
}

/** LZW-decodes TIFF bytes. */
export function lzwDecode(input: Uint8Array, expected = 0): Uint8Array {
  const out = new Uint8Array(Math.max(expected, input.length * 3));
  let length = 0;
  const push = (bytes: Uint8Array | number[]) => {
    if (length + bytes.length > out.length) return false;
    out.set(bytes, length);
    length += bytes.length;
    return true;
  };
  let table: Uint8Array[] = [];
  const reset = () => {
    table = [];
    for (let i = 0; i < 256; i++) table.push(Uint8Array.of(i));
    table.push(new Uint8Array(0), new Uint8Array(0));
  };
  reset();
  let width = 9;
  let position = 0;
  const read = () => {
    let code = 0;
    for (let k = 0; k < width; k++) {
      const at = position + k;
      const byte = input[at >> 3];
      if (byte === undefined) return END;
      code = (code << 1) | ((byte >> (7 - (at & 7))) & 1);
    }
    position += width;
    return code;
  };
  let previous: Uint8Array | null = null;
  for (;;) {
    const code = read();
    if (code === END) break;
    if (code === CLEAR) {
      reset();
      width = 9;
      previous = null;
      continue;
    }
    let entry: Uint8Array;
    if (code < table.length) entry = table[code];
    else if (previous) {
      entry = new Uint8Array(previous.length + 1);
      entry.set(previous);
      entry[previous.length] = previous[0];
    } else break;
    if (!push(entry)) break;
    if (previous) {
      const added = new Uint8Array(previous.length + 1);
      added.set(previous);
      added[previous.length] = entry[0];
      table.push(added);
    }
    previous = entry;
    if (table.length + 1 >= 1 << width && width < 12) width++;
  }
  return out.slice(0, length);
}

// --- Writing ---

/** Samples side by side, 8 bits each, as a TIFF holds them. */
type Raster = {
  width: number;
  height: number;
  /** The bytes, `stride` a pixel; the first `samples` of each are written. */
  data: Uint8Array | Uint8ClampedArray;
  stride: number;
  samples: number;
  /** 2: RGB; 5: separated, CMYK ink (0 none, 255 full). */
  photometric: 2 | 5;
  /** The last sample is (unassociated) alpha. */
  alpha: boolean;
};

/** How a TIFF's strips were made. */
type Strips = {
  width: number;
  height: number;
  samples: number;
  /** Bits a sample: 8 or 16 unsigned, 32 float. */
  bits: 8 | 16 | 32;
  /** 1 none, 5 LZW, 8 Deflate. */
  compression: 1 | 5 | 8;
  /** 1 none, 2 horizontal differences, 3 floating point. */
  predictor: 1 | 2 | 3;
  photometric: 2 | 5;
  alpha: boolean;
  rowsPerStrip: number;
  dpi: number;
  icc?: Uint8Array;
};

/** A TIFF of the raster: one strip set, LZW with the horizontal predictor, at `dpi`, its ICC profile embedded when given. */
function writeTiff(raster: Raster, dpi: number, icc?: Uint8Array): Uint8Array {
  const { data, width, height, stride, samples, photometric, alpha } = raster;
  const rowsPerStrip = Math.max(1, Math.floor(65536 / (width * samples)));
  const strips: Uint8Array[] = [];
  for (let top = 0; top < height; top += rowsPerStrip) {
    const rows = Math.min(rowsPerStrip, height - top);
    const raw = new Uint8Array(rows * width * samples);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < width; x++) {
        const from = ((top + y) * width + x) * stride;
        const to = (y * width + x) * samples;
        for (let c = 0; c < samples; c++) {
          // Horizontal predictor: each sample as the step from the one before.
          const value = data[from + c];
          raw[to + c] = x ? (value - data[from + c - stride]) & 255 : value;
        }
      }
    }
    strips.push(lzwEncode(raw));
  }
  const counts = strips.map((strip) => strip.length);
  const { head, directory, offsets } = tiffEnds(
    counts,
    tiffEntries(
      {
        width,
        height,
        samples,
        bits: 8,
        compression: 5,
        predictor: 2,
        photometric,
        alpha,
        rowsPerStrip,
        dpi,
        icc,
      },
      counts,
    ),
  );
  const last = strips.length - 1;
  const end = offsets[last] + strips[last].length;
  const at = end + (end & 1);
  const out = new Uint8Array(at + directory.length);
  out.set(head);
  strips.forEach((strip, k) => {
    out.set(strip, offsets[k]);
  });
  out.set(directory, at);
  return out;
}

/** The directory's entries for strips made as `made` says, wherever they are. */
const tiffEntries =
  (made: Strips, counts: readonly number[]) =>
  (offsets: number[], offsetType: number): TiffEntry[] => {
    const { width, height, samples, bits, photometric, alpha, icc } = made;
    const { dpi, rowsPerStrip } = made;
    const short = (tag: number, ...values: number[]) => ({
      tag,
      type: SHORT,
      values,
    });
    const long = (tag: number, value: number) => ({
      tag,
      type: LONG,
      values: [value],
    });
    const each = (value: number) => new Array(samples).fill(value) as number[];
    return [
      long(TAG.width, width),
      long(TAG.height, height),
      short(TAG.bits, ...each(bits)),
      short(TAG.compression, made.compression),
      short(TAG.photometric, photometric),
      { tag: TAG.stripOffsets, type: offsetType, values: offsets },
      short(TAG.samples, samples),
      long(TAG.rowsPerStrip, rowsPerStrip),
      { tag: TAG.stripBytes, type: offsetType, values: counts },
      { tag: TAG.xResolution, type: RATIONAL, values: [dpi, 1] },
      { tag: TAG.yResolution, type: RATIONAL, values: [dpi, 1] },
      short(TAG.planar, 1),
      short(TAG.resolutionUnit, 2),
      short(TAG.predictor, made.predictor),
      ...(photometric === 5 ? [short(TAG.inkSet, 1)] : []),
      ...(alpha ? [short(TAG.extraSamples, 2)] : []),
      // 1 unsigned integers, 3 IEEE floats.
      ...(bits > 8
        ? [short(TAG.sampleFormat, ...each(bits === 32 ? 3 : 1))]
        : []),
      ...(icc ? [{ tag: TAG.icc, type: BYTES, values: icc }] : []),
    ];
  };

const hasAlpha = (data: Uint8ClampedArray | Uint8Array, stride: number) => {
  for (let p = stride - 1; p < data.length; p += stride) {
    if (data[p] !== 255) return true;
  }
  return false;
};

/**
 * A TIFF of `image`: RGB, or RGBA when any pixel is not opaque, 8 bits,
 * LZW with the horizontal predictor, at `dpi`, with `icc` embedded when given.
 */
export function encodeTiff(
  image: Rgba,
  dpi = 72,
  icc?: Uint8Array,
): Uint8Array {
  const alpha = hasAlpha(image.data, 4);
  return writeTiff(
    { ...image, stride: 4, samples: alpha ? 4 : 3, photometric: 2, alpha },
    dpi,
    icc,
  );
}

/**
 * A CMYK TIFF, as Photoshop saves one in CMYK mode: `ink` four bytes a
 * pixel (0 no ink, 255 full), with `alpha` (a byte a pixel) as a fifth
 * sample when any is not opaque, and the press's profile embedded.
 */
export function encodeCmykTiff(
  image: { ink: Uint8Array; alpha?: Uint8Array; width: number; height: number },
  dpi: number,
  icc: Uint8Array,
): Uint8Array {
  const { ink, alpha, width, height } = image;
  if (!alpha || !hasAlpha(alpha, 1)) {
    return writeTiff(
      {
        data: ink,
        width,
        height,
        stride: 4,
        samples: 4,
        photometric: 5,
        alpha: false,
      },
      dpi,
      icc,
    );
  }
  const data = new Uint8Array(width * height * 5);
  for (let p = 0; p < width * height; p++) {
    data.set(ink.subarray(p * 4, p * 4 + 4), p * 5);
    data[p * 5 + 4] = alpha[p];
  }
  return writeTiff(
    { data, width, height, stride: 5, samples: 5, photometric: 5, alpha: true },
    dpi,
    icc,
  );
}

export type DeepTiffOptions = {
  /** 16: unsigned, each sample cut to 0–1; 32: IEEE floats, nothing cut. */
  bits: 16 | 32;
  /** Deflate (Photoshop's "ZIP", with its predictor) or none. Deflate when not given. */
  compression?: 'deflate' | 'none';
  dpi?: number;
  /**
   * The ICC profile the samples are in. At 32 bits with `linear` samples,
   * a linear sRGB profile when not given (one given must be linear too).
   */
  icc?: Uint8Array;
  /** At 32 bits: linear light (the default) or the samples as given. */
  transfer?: FloatTransfer;
  /** A BigTIFF even when a classic one holds it; one past 4 GiB always is. */
  big?: boolean;
};

/** `rows` rows of `samples` a pixel, from a band's four from its row `top`, as `bits` little-endian samples. */
function deepRows(
  floats: Float32Array,
  width: number,
  samples: number,
  bits: 16 | 32,
  predict: boolean,
  top: number,
  rows: number,
): Uint8Array {
  const count = width * samples;
  const out = new Uint8Array(rows * count * (bits / 8));
  const row = new Float32Array(count);
  const words = new Uint32Array(row.buffer);
  for (let y = 0; y < rows; y++) {
    const from = (top + y) * width * 4;
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < samples; c++) {
        row[x * samples + c] = floats[from + x * 4 + c];
      }
    }
    const at = y * count * (bits / 8);
    if (bits === 16) {
      for (let i = 0; i < count; i++) {
        const v = sample16(row[i]);
        // Predictor 2: each sample as the step from the one a pixel before.
        const written =
          predict && i >= samples
            ? (v - sample16(row[i - samples])) & 65535
            : v;
        out[at + i * 2] = written & 255;
        out[at + i * 2 + 1] = written >> 8;
      }
    } else if (predict) {
      predictFloatRow(row, out.subarray(at, at + count * 4), samples);
    } else {
      for (let i = 0; i < count; i++) {
        const w = words[i];
        out[at + i * 4] = w & 255;
        out[at + i * 4 + 1] = (w >>> 8) & 255;
        out[at + i * 4 + 2] = (w >>> 16) & 255;
        out[at + i * 4 + 3] = w >>> 24;
      }
    }
  }
  return out;
}

/**
 * A TIFF of the float picture at 16 or 32 bits a sample, as Photoshop
 * saves a 16 or 32 Bits/Channel document: RGB, or RGBA (unassociated
 * alpha) when any pixel is see-through; Deflate with the horizontal
 * predictor (16) or the floating-point one (32), or not compressed. Each
 * strip is deflated by `deflater`: here, or on other threads, a band's
 * strips at once. `bigTiff` when the file is a BigTIFF: past 4 GiB, or
 * when `big` asks for one.
 */
export async function encodeDeepTiff(
  picture: FloatPicture | FloatRows,
  options: DeepTiffOptions,
  deflater: Deflater = platformDeflater,
  limits: BandLimits = {},
): Promise<{ blob: Blob; bigTiff: boolean }> {
  const source = rowsOf(picture);
  const { width, height } = source;
  const { bits, compression = 'deflate', dpi = 72 } = options;
  const linear = bits === 32 && (options.transfer ?? 'linear') === 'linear';
  const icc = options.icc ?? (linear ? linearSrgbIcc() : undefined);
  const alpha = !(await rowsOpaque(source, limits));
  const samples = alpha ? 4 : 3;
  const deflated = compression === 'deflate';
  // About 256 KB a strip before compression.
  const rowBytes = width * samples * (bits / 8);
  const rowsPerStrip = Math.max(1, Math.floor(262144 / rowBytes));
  const pieces = new TiffPieces(limits.part);
  await eachBand(source, rowsPerStrip, limits, async (floats, _top, rows) => {
    if (linear) curveInPlace(floats);
    const strips: (Uint8Array | Promise<Uint8Array>)[] = [];
    for (let y = 0; y < rows; y += rowsPerStrip) {
      const count = Math.min(rowsPerStrip, rows - y);
      const raw = deepRows(floats, width, samples, bits, deflated, y, count);
      strips.push(deflated ? deflater.pack(raw) : raw);
    }
    for (const strip of await Promise.all(strips)) pieces.add(strip);
  });
  const { head, directory, big } = tiffEnds(
    pieces.counts,
    tiffEntries(
      {
        width,
        height,
        samples,
        bits,
        compression: deflated ? 8 : 1,
        predictor: deflated ? (bits === 32 ? 3 : 2) : 1,
        photometric: 2,
        alpha,
        rowsPerStrip,
        dpi,
        icc,
      },
      pieces.counts,
    ),
    options.big,
  );
  return {
    blob: new Blob([head, ...pieces.parts.take(), directory], {
      type: 'image/tiff',
    }),
    bigTiff: big,
  };
}

// --- Reading ---

type Entry = { type: number; count: number; values: number[] };

/** Bytes a value of each TIFF type takes. */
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
  16: 8,
};

/** A view of `length` of a file's bytes from `at`. */
export type TiffBytes = (at: number, length: number) => DataView;

/**
 * A TIFF's first directory, each tag's values: classic or BigTIFF, read
 * from `bytes` where it lies, so a file larger than a buffer can be given
 * a stretch at a time. Throws when it is not a TIFF.
 */
export function tiffDirectory(bytes: TiffBytes): {
  little: boolean;
  tags: Map<number, Entry>;
} {
  const head = bytes(0, 8);
  const order = head.getUint16(0, false);
  if (order !== 0x4949 && order !== 0x4d4d) throw new Error('Not a TIFF file.');
  const little = order === 0x4949;
  const version = head.getUint16(2, little);
  const big = version === 43 && head.getUint16(4, little) === 8;
  if (!big && version !== 42) throw new Error('Not a TIFF file.');
  // Offsets and counts: 8 bytes in a BigTIFF, 4 in a classic one.
  const word = big ? 8 : 4;
  const wordOf = (view: DataView, at: number) =>
    big ? Number(view.getBigUint64(at, little)) : view.getUint32(at, little);
  const at = big ? wordOf(bytes(8, 8), 0) : head.getUint32(4, little);
  const start = big ? 8 : 2;
  const count = big
    ? wordOf(bytes(at, 8), 0)
    : bytes(at, 2).getUint16(0, little);
  const entrySize = 4 + word * 2;
  const tags = new Map<number, Entry>();
  for (let k = 0; k < count; k++) {
    const entry = bytes(at + start + k * entrySize, entrySize);
    const tag = entry.getUint16(0, little);
    const type = entry.getUint16(2, little);
    const n = wordOf(entry, 4);
    const size = SIZES[type] ?? 1;
    const most = Math.min(n, 1 << 20);
    const far = size * n > word;
    const view = far ? bytes(wordOf(entry, 4 + word), size * most) : entry;
    const where = far ? 0 : 4 + word;
    const values: number[] = [];
    for (let i = 0; i < most; i++) {
      const from = where + i * size;
      if (type === SHORT || type === 8) {
        values.push(view.getUint16(from, little));
      } else if (type === LONG || type === 9) {
        values.push(view.getUint32(from, little));
      } else if (type === LONG8) {
        values.push(Number(view.getBigUint64(from, little)));
      } else if (type === RATIONAL || type === 10) {
        values.push(
          view.getUint32(from, little) /
            (view.getUint32(from + 4, little) || 1),
        );
      } else values.push(view.getUint8(from));
    }
    tags.set(tag, { type, count: n, values });
  }
  return { little, tags };
}

/** A TIFF's first picture as its samples, before they become colors. */
type Samples = {
  width: number;
  height: number;
  /** Samples a pixel. */
  samples: number;
  bits: number;
  float: boolean;
  photometric: number;
  tags: Map<number, Entry>;
  /** width × height × samples values, side by side: the file's integers, or floats. */
  values: Uint8Array | Uint16Array | Float32Array;
};

/** How many Deflate pieces inflate past the one being read. */
const INFLATE_AHEAD = 16;

/**
 * The first picture's samples: 8 or 16 bits, and with `floats` also 32-bit
 * floating point (SampleFormat 3), from strips or tiles, with the
 * horizontal or floating-point predictor undone.
 */
async function readSamples(
  file: Uint8Array,
  inflate: Inflate | undefined,
  floats: boolean,
  /** Looks at its colors before any piece is read; throws to stop. */
  before?: (photometric: number, samples: number) => void,
): Promise<Samples> {
  if (file.length < 8) throw new Error('Not a TIFF file.');
  const { little, tags } = tiffDirectory(
    (at, length) => new DataView(file.buffer, file.byteOffset + at, length),
  );
  const one = (tag: number, fallback: number) =>
    tags.get(tag)?.values[0] ?? fallback;
  const width = one(TAG.width, 0);
  const height = one(TAG.height, 0);
  if (!width || !height) throw new Error('The TIFF has no picture.');
  const samples = one(TAG.samples, 1);
  const bits = one(TAG.bits, 1);
  const compression = one(TAG.compression, 1);
  const photometric = one(TAG.photometric, samples >= 3 ? 2 : 1);
  const predictor = one(TAG.predictor, 1);
  const float = one(TAG.sampleFormat, 1) === 3;
  before?.(photometric, samples);
  if (one(TAG.planar, 1) !== 1) {
    throw new Error(
      'This TIFF keeps its colors apart (planar), which can’t be read yet.',
    );
  }
  const floatsRead = floats && float && bits === 32;
  if (!floatsRead && bits !== 8 && bits !== 16) {
    throw new Error(`A ${bits}-bit TIFF can’t be read yet.`);
  }
  if (!floatsRead && float) {
    throw new Error('A floating-point TIFF can’t be read yet.');
  }
  const bytesPer = bits / 8;
  const tiled = tags.has(TAG.tileOffsets);
  const pieceWidth = tiled ? one(TAG.tileWidth, width) : width;
  const pieceHeight = tiled
    ? one(TAG.tileLength, height)
    : Math.min(height, one(TAG.rowsPerStrip, height));
  const offsets =
    tags.get(tiled ? TAG.tileOffsets : TAG.stripOffsets)?.values ?? [];
  const counts = tags.get(tiled ? TAG.tileBytes : TAG.stripBytes)?.values ?? [];
  const across = tiled ? Math.ceil(width / pieceWidth) : 1;
  const size = width * height * samples;
  const values = float
    ? new Float32Array(size)
    : bits === 16
      ? new Uint16Array(size)
      : new Uint8Array(size);
  const rowSamples = pieceWidth * samples;
  const rowBytes = rowSamples * bytesPer;
  const pieceBytes = rowBytes * pieceHeight;
  const row = new Uint16Array(rowSamples);
  const floatRow = new Uint8Array(float ? rowBytes : 0);
  const floatView = new DataView(floatRow.buffer);
  const rawOf = (k: number) =>
    file.subarray(offsets[k], offsets[k] + (counts[k] ?? 0));
  const deflated = compression === 8 || compression === 32946;
  if (deflated && !inflate) {
    throw new Error('This TIFF needs Deflate to be read.');
  }
  // Pieces inflate a few ahead of the one read, so an inflate on other
  // threads (the file workers) keeps them all busy; few, so memory holds
  // only those.
  const inflating = new Map<number, Promise<Uint8Array>>();
  let started = 0;
  const inflated = (k: number) => {
    while (
      inflate &&
      started < offsets.length &&
      started <= k + INFLATE_AHEAD
    ) {
      const piece = inflate(rawOf(started), pieceBytes);
      // Read in turn below; one that fails before its turn waits for it.
      piece.catch(() => {});
      inflating.set(started++, piece);
    }
    const piece = inflating.get(k) as Promise<Uint8Array>;
    // Let it go once read.
    inflating.delete(k);
    return piece;
  };
  for (let k = 0; k < offsets.length; k++) {
    const raw = rawOf(k);
    let bytes: Uint8Array;
    if (compression === 1) bytes = raw;
    else if (compression === 5) bytes = lzwDecode(raw, pieceBytes);
    else if (compression === 32773) bytes = packBitsDecode(raw, pieceBytes);
    else if (deflated) bytes = await inflated(k);
    else {
      throw new Error(
        'This TIFF is compressed in a way that can’t be read yet (JPEG in TIFF).',
      );
    }
    const px = tiled ? (k % across) * pieceWidth : 0;
    const py = tiled ? Math.floor(k / across) * pieceHeight : k * pieceHeight;
    const rows = Math.min(pieceHeight, height - py);
    const columns = Math.min(pieceWidth, width - px);
    for (let y = 0; y < rows; y++) {
      const to = ((py + y) * width + px) * samples;
      if (float) {
        floatRow.fill(0);
        floatRow.set(bytes.subarray(y * rowBytes, (y + 1) * rowBytes));
        // The predictor leaves each value big-endian, whatever the file's order.
        if (predictor === 3) undoFloatPredictor(floatRow, bytesPer, samples);
        const little32 = little && predictor !== 3;
        for (let i = 0; i < columns * samples; i++) {
          values[to + i] = floatView.getFloat32(i * 4, little32);
        }
        continue;
      }
      for (let i = 0; i < rowSamples; i++) {
        const at = y * rowBytes + i * bytesPer;
        row[i] =
          bytesPer === 1
            ? (bytes[at] ?? 0)
            : little
              ? (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8)
              : ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0);
        if (predictor === 2 && i >= samples) {
          row[i] = (row[i] + row[i - samples]) & (bytesPer === 1 ? 255 : 65535);
        }
      }
      values.set(row.subarray(0, columns * samples), to);
    }
  }
  return { width, height, samples, bits, float, photometric, tags, values };
}

const profileOf = (tags: Map<number, Entry>) => {
  const profile = tags.get(TAG.icc)?.values;
  return profile && Uint8Array.from(profile);
};

/** The first picture in a TIFF file, 8 bits a sample; `bits` the file's own. */
export async function decodeTiff(
  file: Uint8Array,
  inflate?: Inflate,
): Promise<Rgba & { bits: number }> {
  const { width, height, samples, bits, photometric, tags, values } =
    await readSamples(file, inflate, false);
  const out = new Uint8ClampedArray(width * height * 4);
  // Ink, four bytes a pixel, shown through the profile once all is read.
  const ink =
    photometric === 5 && samples >= 4
      ? new Uint8Array(width * height * 4)
      : null;
  for (let p = 0; p < width * height; p++) {
    const to = p * 4;
    const v = (c: number) => {
      const value = values[p * samples + c];
      return bits === 8 ? value : value >> 8;
    };
    if (ink) {
      ink[to] = v(0);
      ink[to + 1] = v(1);
      ink[to + 2] = v(2);
      ink[to + 3] = v(3);
      out[to + 3] = samples >= 5 ? v(4) : 255;
    } else if (samples >= 3 && photometric === 2) {
      out[to] = v(0);
      out[to + 1] = v(1);
      out[to + 2] = v(2);
      out[to + 3] = samples >= 4 ? v(3) : 255;
    } else {
      const gray = photometric === 0 ? 255 - v(0) : v(0);
      out[to] = gray;
      out[to + 1] = gray;
      out[to + 2] = gray;
      out[to + 3] = samples >= 2 ? v(1) : 255;
    }
  }
  if (ink) inkToRgb(ink, out, profileOf(tags));
  return { data: out, width, height, bits };
}

/**
 * A CMYK TIFF's ink at its own precision (8 or 16 bits), for the GPU
 * engine to show through its profile (`shownInkPicture`): four values a
 * pixel, C, M, Y and K (0 none – 1 full), its transparency a value a
 * pixel when it has one, and its ICC profile.
 */
export type InkPicture = {
  width: number;
  height: number;
  bits: number;
  ink: Float32Array;
  alpha: Float32Array | null;
  icc?: Uint8Array;
};

/** A CMYK TIFF's ink at its own precision; throws (`LowerPrecision`) for a TIFF of other colors. */
export async function decodeTiffInk(
  file: Uint8Array,
  inflate: Inflate = boundedInflate,
): Promise<InkPicture> {
  const { width, height, samples, bits, tags, values } = await readSamples(
    file,
    inflate,
    false,
    (photometric, samples) => {
      if (photometric !== 5 || samples < 4) {
        throw new LowerPrecision('This TIFF holds no ink.');
      }
    },
  );
  const scale = 1 / (2 ** bits - 1);
  const count = width * height;
  const ink = new Float32Array(count * 4);
  const alpha = samples >= 5 ? new Float32Array(count) : null;
  for (let p = 0; p < count; p++) {
    const from = p * samples;
    for (let c = 0; c < 4; c++) ink[p * 4 + c] = values[from + c] * scale;
    if (alpha) alpha[p] = values[from + 4] * scale;
  }
  const icc = profileOf(tags);
  return { width, height, bits, ink, alpha, ...(icc ? { icc } : {}) };
}

/** A TIFF `decodeTiffFloat` doesn't take whose colors `decodeTiff` reads at 8 bits (CMYK …). */
export class LowerPrecision extends Error {}

/**
 * The first picture in a TIFF file at its full precision, for the 32-bit
 * engine: 8- and 16-bit integers and 32-bit floats, gray or RGB, with or
 * without alpha (premultiplied alpha undone), its ICC profile kept. Floats
 * are linear light, as Photoshop and others write them.
 */
export async function decodeTiffFloat(
  file: Uint8Array,
  inflate: Inflate = boundedInflate,
): Promise<FloatPicture> {
  const { width, height, samples, bits, float, photometric, tags, values } =
    await readSamples(file, inflate, true, (photometric, samples) => {
      if (photometric === 5) {
        throw new LowerPrecision(
          'A CMYK TIFF can’t be read at full precision yet.',
        );
      }
      if (photometric > 2 || (photometric === 2 && samples < 3)) {
        throw new LowerPrecision(
          'This TIFF’s colors can’t be read at full precision yet.',
        );
      }
    });
  const color = photometric === 2;
  const scale = float ? 1 : 1 / (2 ** bits - 1);
  const alpha = color ? 3 : 1;
  const hasAlpha = samples > alpha;
  // ExtraSamples 1: the colors were multiplied by alpha.
  const associated = hasAlpha && tags.get(TAG.extraSamples)?.values[0] === 1;
  const data = new Float32Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const from = p * samples;
    const to = p * 4;
    const a = hasAlpha ? values[from + alpha] * scale : 1;
    const over = associated && a > 0 ? 1 / a : 1;
    if (color) {
      data[to] = values[from] * scale * over;
      data[to + 1] = values[from + 1] * scale * over;
      data[to + 2] = values[from + 2] * scale * over;
    } else {
      const v = values[from] * scale;
      const gray = (photometric === 0 ? 1 - v : v) * over;
      data[to] = gray;
      data[to + 1] = gray;
      data[to + 2] = gray;
    }
    data[to + 3] = a;
  }
  const picture: FloatPicture = { width, height, data, bits };
  const profile = profileOf(tags);
  if (profile) picture.profile = profile;
  if (float) picture.linear = true;
  return picture;
}
