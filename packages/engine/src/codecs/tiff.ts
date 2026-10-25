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
 * 32-bit float (`encodeDeepTiff`).
 */

import { inkToRgb } from '../color/separation';
import { type Deflate, deflate, inflateAtMost } from './deflate';
import {
  type FloatPicture,
  type FloatTransfer,
  floatSamples,
  isOpaque,
  linearSrgbIcc,
  inflate as platformInflate,
  predictFloatRow,
  sample16,
  undoFloatPredictor,
} from './float-picture';
import { packBitsDecode } from './packbits';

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

/** A TIFF's pixels ready to write: the strips already made, and how. */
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
  strips: Uint8Array[];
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
  return tiffFile(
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
      strips,
    },
    dpi,
    icc,
  );
}

/** The file around strips made: header, the strips, then the directory and its values. */
function tiffFile(made: Strips, dpi: number, icc?: Uint8Array): Uint8Array {
  const { width, height, samples, bits, photometric, alpha } = made;
  const { compression, predictor, rowsPerStrip, strips } = made;
  const entries: [number, number, number, number[] | Uint8Array][] = [];
  const header = 8;
  let offset = header;
  const stripOffsets: number[] = [];
  for (const strip of strips) {
    stripOffsets.push(offset);
    offset += strip.length + (strip.length & 1);
  }
  const extra = new Map<number, number[]>();
  // [tag, type (3 short, 4 long, 5 rational, 7 bytes), count, values]
  entries.push([TAG.width, 4, 1, [width]]);
  entries.push([TAG.height, 4, 1, [height]]);
  entries.push([TAG.bits, 3, samples, new Array(samples).fill(bits)]);
  entries.push([TAG.compression, 3, 1, [compression]]);
  entries.push([TAG.photometric, 3, 1, [photometric]]);
  entries.push([TAG.stripOffsets, 4, strips.length, stripOffsets]);
  entries.push([TAG.samples, 3, 1, [samples]]);
  entries.push([TAG.rowsPerStrip, 4, 1, [rowsPerStrip]]);
  entries.push([
    TAG.stripBytes,
    4,
    strips.length,
    strips.map((strip) => strip.length),
  ]);
  entries.push([TAG.xResolution, 5, 1, [dpi, 1]]);
  entries.push([TAG.yResolution, 5, 1, [dpi, 1]]);
  entries.push([TAG.planar, 3, 1, [1]]);
  entries.push([TAG.resolutionUnit, 3, 1, [2]]);
  entries.push([TAG.predictor, 3, 1, [predictor]]);
  if (photometric === 5) entries.push([TAG.inkSet, 3, 1, [1]]);
  if (alpha) entries.push([TAG.extraSamples, 3, 1, [2]]);
  if (bits > 8) {
    // 1 unsigned integers, 3 IEEE floats.
    const format = bits === 32 ? 3 : 1;
    entries.push([
      TAG.sampleFormat,
      3,
      samples,
      new Array(samples).fill(format),
    ]);
  }
  if (icc) entries.push([TAG.icc, 7, icc.length, icc]);
  const directory = offset;
  const directorySize = 2 + entries.length * 12 + 4;
  let valuesAt = directory + directorySize;
  const size = (type: number) =>
    type === 3 ? 2 : type === 5 ? 8 : type === 7 ? 1 : 4;
  for (const [tag, type, count] of entries) {
    const bytes = count * size(type);
    if (bytes > 4) {
      extra.set(tag, [valuesAt]);
      valuesAt += bytes + (bytes & 1);
    }
  }
  const out = new Uint8Array(valuesAt);
  const view = new DataView(out.buffer);
  out.set([0x49, 0x49, 42, 0]);
  view.setUint32(4, directory, true);
  stripOffsets.forEach((at, k) => {
    out.set(strips[k], at);
  });
  view.setUint16(directory, entries.length, true);
  const write = (at: number, type: number, values: number[] | Uint8Array) => {
    if (type === 7) {
      out.set(values, at);
      return;
    }
    values.forEach((value, k) => {
      if (type === 3) view.setUint16(at + k * 2, value, true);
      else view.setUint32(at + k * 4, value, true);
    });
  };
  entries.forEach(([tag, type, count, values], k) => {
    const at = directory + 2 + k * 12;
    view.setUint16(at, tag, true);
    view.setUint16(at + 2, type, true);
    view.setUint32(at + 4, count, true);
    const far = extra.get(tag);
    if (far) {
      view.setUint32(at + 8, far[0], true);
      write(far[0], type === 5 ? 4 : type, values);
    } else write(at + 8, type === 5 ? 4 : type, values);
  });
  view.setUint32(directory + directorySize - 4, 0, true);
  return out;
}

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
};

/** Each row of `samples` a pixel, from the float picture's four, as `bits` little-endian samples. */
function deepRows(
  picture: FloatPicture,
  floats: Float32Array,
  samples: number,
  bits: 16 | 32,
  predict: boolean,
  top: number,
  rows: number,
): Uint8Array {
  const { width } = picture;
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
 * strip is deflated by `pack`: here, or on other threads, strips at once.
 */
export async function encodeDeepTiff(
  picture: FloatPicture,
  options: DeepTiffOptions,
  pack: Deflate = deflate,
): Promise<Uint8Array> {
  const { width, height } = picture;
  const { bits, compression = 'deflate', dpi = 72 } = options;
  const transfer = bits === 32 ? (options.transfer ?? 'linear') : 'as-given';
  const icc =
    options.icc ?? (transfer === 'linear' ? linearSrgbIcc() : undefined);
  const alpha = !isOpaque(picture);
  const samples = alpha ? 4 : 3;
  const floats = floatSamples(picture, transfer);
  const deflated = compression === 'deflate';
  // About 256 KB a strip before compression.
  const rowBytes = width * samples * (bits / 8);
  const rowsPerStrip = Math.max(1, Math.floor(262144 / rowBytes));
  const strips: Promise<Uint8Array>[] = [];
  for (let top = 0; top < height; top += rowsPerStrip) {
    const rows = Math.min(rowsPerStrip, height - top);
    const raw = deepRows(picture, floats, samples, bits, deflated, top, rows);
    strips.push(deflated ? pack(raw) : Promise.resolve(raw));
  }
  return tiffFile(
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
      strips: await Promise.all(strips),
    },
    dpi,
    icc,
  );
}

// --- Reading ---

type Entry = { type: number; count: number; values: number[] };

function readDirectory(view: DataView, little: boolean, at: number) {
  const tags = new Map<number, Entry>();
  const count = view.getUint16(at, little);
  const size: Record<number, number> = {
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
  for (let k = 0; k < count; k++) {
    const entry = at + 2 + k * 12;
    const tag = view.getUint16(entry, little);
    const type = view.getUint16(entry + 2, little);
    const n = view.getUint32(entry + 4, little);
    const bytes = (size[type] ?? 1) * n;
    const where = bytes > 4 ? view.getUint32(entry + 8, little) : entry + 8;
    const values: number[] = [];
    const most = Math.min(n, 1 << 20);
    for (let i = 0; i < most; i++) {
      if (type === 3 || type === 8)
        values.push(view.getUint16(where + i * 2, little));
      else if (type === 4 || type === 9 || type === 16)
        values.push(view.getUint32(where + i * (type === 16 ? 8 : 4), little));
      else if (type === 5 || type === 10)
        values.push(
          view.getUint32(where + i * 8, little) /
            (view.getUint32(where + i * 8 + 4, little) || 1),
        );
      else values.push(view.getUint8(where + i));
    }
    tags.set(tag, { type, count: n, values });
  }
  return tags;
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
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const order = view.getUint16(0, false);
  if (order !== 0x4949 && order !== 0x4d4d) throw new Error('Not a TIFF file.');
  const little = order === 0x4949;
  if (view.getUint16(2, little) !== 42) throw new Error('Not a TIFF file.');
  const tags = readDirectory(view, little, view.getUint32(4, little));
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
