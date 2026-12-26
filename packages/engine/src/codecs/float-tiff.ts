import { deflate, inflateAtMost } from './deflate';
import { bytesOfFloats, floatRowWords, predictFloatRow } from './float-rows';

/*
 * The pixels the app makes and keeps (an asset: merged, rasterized or
 * stamped layers, a selection's mask …) as a file, at the 32-bit engine's
 * precision (RT-129): a TIFF of 32-bit IEEE floats (SampleFormat 3), the
 * floating-point predictor (Predictor 3) and Deflate, in 256 × 256 tiles,
 * as Photoshop and libtiff write and read one. A picture is RGBA with
 * straight (unassociated) alpha (ExtraSamples 2); a mask, which means one
 * number a pixel, is that one sample alone (BlackIsZero, RT-140). Every
 * float comes back bit for bit: values past 0–1, −0, infinities, NaNs with
 * their payloads (the bits are moved as words, never as numbers). A file
 * past 4 GiB is a BigTIFF. Written to a Blob made of its tiles, and read a
 * tile at a time from one, so neither holds the file whole; a tile never
 * inflates past its size. Pure but for the platform's Deflate.
 *
 * The work is cut into bands, a row of tiles each (`deflateBand`,
 * `inflateBand`), so the file workers (`file-worker/`) can share it out:
 * every band's bytes are the same whoever makes them, and
 * `assembleFloatTiff` puts the file together around them.
 */

/** The type of the file: a TIFF. */
export const FLOAT_TIFF_TYPE = 'image/tiff';

/** Floats a pixel: RGBA (alpha straight), or one, a mask's. */
export type FloatSamples = 1 | 4;

/**
 * A picture's floats, pixel by pixel, row by row: four a pixel, RGBA with
 * alpha straight, unless `samples` says one (a mask).
 */
export type FloatPixels = {
  width: number;
  height: number;
  data: Float32Array;
  samples?: FloatSamples;
};

/** What a file holds before its pixels: its size and floats a pixel. */
export type FloatShape = {
  width: number;
  height: number;
  samples: FloatSamples;
};

/** A side of a tile, in pixels (a multiple of 16, as TIFF asks), and the rows of a band. */
export const FLOAT_TIFF_TILE = 256;
const TILE = FLOAT_TIFF_TILE;
/** Tiles deflated or inflated at once. */
const AT_ONCE = 8;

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
  planar: 284,
  predictor: 317,
  tileWidth: 322,
  tileLength: 323,
  tileOffsets: 324,
  tileBytes: 325,
  extraSamples: 338,
  sampleFormat: 339,
} as const;

/** TIFF's types: their codes and bytes a value. */
const SHORT = 3;
const LONG = 4;
const LONG8 = 16;
const SIZE: Record<number, number> = { [SHORT]: 2, [LONG]: 4, [LONG8]: 8 };

/** Photometric interpretation: one sample, 0 black (a mask); RGB. */
const GRAY = 1;
const RGB = 2;

const DAMAGED = 'This pixel file is damaged.';

/** Runs `work` on each of `count` things, `AT_ONCE` at a time, in order. */
async function inTurn<T>(
  count: number,
  work: (k: number) => Promise<T>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < count; from += AT_ONCE) {
    const batch = [];
    for (let k = from; k < Math.min(count, from + AT_ONCE); k++) {
      batch.push(work(k));
    }
    out.push(...(await Promise.all(batch)));
  }
  return out;
}

/* ---------- writing ---------- */

/** The rows of each band of a picture `height` tall: a row of tiles each, top first. */
export function floatTiffBandRows(height: number): number[] {
  return Array.from({ length: Math.ceil(height / TILE) }, (_, k) =>
    Math.min(TILE, height - k * TILE),
  );
}

/**
 * One tile's bytes before Deflate: each row's floats as their bits in
 * planes, each byte the step from the one a pixel before (Predictor 3).
 * Past the picture's edge the tile is zeros. `words` are the band's.
 */
function tileOf(
  words: Uint32Array,
  width: number,
  rows: number,
  samples: number,
  left: number,
): Uint8Array {
  const pixel = samples * 4;
  const out = new Uint8Array(TILE * TILE * pixel);
  const rowWords = new Uint32Array(TILE * samples);
  // The same words seen as floats: `predictFloatRow` reads their bits.
  const row = new Float32Array(rowWords.buffer);
  const columns = Math.min(TILE, width - left);
  const rowBytes = TILE * pixel;
  for (let y = 0; y < rows; y++) {
    const from = (y * width + left) * samples;
    rowWords.set(words.subarray(from, from + columns * samples));
    predictFloatRow(
      row,
      out.subarray(y * rowBytes, (y + 1) * rowBytes),
      samples,
    );
  }
  return out;
}

/** The one word a tile is made of; null when there are more. */
function flatWord(
  words: Uint32Array,
  width: number,
  rows: number,
  samples: number,
  left: number,
): number | null {
  const count = Math.min(TILE, width - left) * samples;
  const word = words[left * samples];
  for (let y = 0; y < rows; y++) {
    const from = (y * width + left) * samples;
    for (let i = from; i < from + count; i++) {
      if (words[i] !== word) return null;
    }
  }
  return word;
}

/** Tiles of one word, deflated: a mask is mostly those, all in or all out. */
const flat = new Map<string, Promise<Uint8Array>>();
/** Of how many words and sizes they are kept. */
const MOST_FLAT = 16;

async function deflatedTile(
  words: Uint32Array,
  width: number,
  rows: number,
  samples: number,
  left: number,
): Promise<Uint8Array> {
  const made = () => deflate(tileOf(words, width, rows, samples, left));
  const word = flatWord(words, width, rows, samples, left);
  if (word === null) return made();
  // Past the picture's edge a tile is zeros: one of zeros is, whatever its size.
  const size = word === 0 ? '' : ` ${Math.min(TILE, width - left)}x${rows}`;
  const key = `${samples} ${word}${size}`;
  let kept = flat.get(key);
  if (!kept) {
    if (flat.size >= MOST_FLAT) flat.clear();
    kept = made();
    flat.set(key, kept);
    kept.catch(() => flat.delete(key));
  }
  // Its own bytes: they are handed over to another thread.
  return (await kept).slice();
}

/**
 * One band's tiles as they go in the file, left to right: predicted and
 * deflated. `band` is the band's `rows` rows of floats, `width` × `samples`
 * a row; the bytes are the same on any thread.
 */
export async function deflateBand(
  band: Float32Array,
  width: number,
  rows: number,
  samples: FloatSamples,
): Promise<Uint8Array[]> {
  if (band.length !== width * rows * samples || !width || !rows) {
    throw new Error('These are not the pixels of a band that size.');
  }
  const words = new Uint32Array(band.buffer, band.byteOffset, band.length);
  return inTurn(Math.ceil(width / TILE), (k) =>
    deflatedTile(words, width, rows, samples, k * TILE),
  );
}

type Entry = { tag: number; type: number; values: number[] };

/**
 * The file around its tiles, deflated (`deflateBand`), band by band, left
 * to right: the header, the tiles and the directory. `big` writes a BigTIFF
 * even when a classic one would hold it (one past 4 GiB always is).
 */
export function assembleFloatTiff(
  shape: FloatShape,
  tiles: Uint8Array[],
  options: { big?: boolean } = {},
): Blob {
  const { width, height, samples } = shape;
  if (
    tiles.length !== Math.ceil(width / TILE) * Math.ceil(height / TILE) ||
    !tiles.length
  ) {
    throw new Error('These are not the tiles of a picture that size.');
  }
  const tilesBytes = tiles.reduce(
    (sum, t) => sum + t.length + (t.length & 1),
    0,
  );
  // The directory and its values come to well under a kilobyte a tile.
  const big =
    options.big || 16 + tilesBytes + 24 * tiles.length + 1024 > 2 ** 32 - 1;
  const header = big ? 16 : 8;
  const offsets: number[] = [];
  let at = header;
  for (const tile of tiles) {
    offsets.push(at);
    at += tile.length + (tile.length & 1);
  }
  const offsetType = big ? LONG8 : LONG;
  const each = (value: number) => Array.from({ length: samples }, () => value);
  const entries: Entry[] = [
    { tag: TAG.width, type: LONG, values: [width] },
    { tag: TAG.height, type: LONG, values: [height] },
    { tag: TAG.bits, type: SHORT, values: each(32) },
    // Adobe's Deflate (zlib).
    { tag: TAG.compression, type: SHORT, values: [8] },
    { tag: TAG.photometric, type: SHORT, values: [samples === 1 ? GRAY : RGB] },
    { tag: TAG.samples, type: SHORT, values: [samples] },
    // The samples of a pixel side by side.
    { tag: TAG.planar, type: SHORT, values: [1] },
    // The floating-point predictor.
    { tag: TAG.predictor, type: SHORT, values: [3] },
    { tag: TAG.tileWidth, type: LONG, values: [TILE] },
    { tag: TAG.tileLength, type: LONG, values: [TILE] },
    { tag: TAG.tileOffsets, type: offsetType, values: offsets },
    {
      tag: TAG.tileBytes,
      type: offsetType,
      values: tiles.map((t) => t.length),
    },
    // Alpha, not multiplied into the colors (a mask has none).
    ...(samples === 4
      ? [{ tag: TAG.extraSamples, type: SHORT, values: [2] }]
      : []),
    // IEEE floats.
    { tag: TAG.sampleFormat, type: SHORT, values: each(3) },
  ];
  const directory = directoryOf(entries, at, big);
  const head = new Uint8Array(header);
  const view = new DataView(head.buffer);
  head.set([0x49, 0x49]);
  if (big) {
    view.setUint16(2, 43, true);
    view.setUint16(4, 8, true);
    view.setBigUint64(8, BigInt(at), true);
  } else {
    view.setUint16(2, 42, true);
    view.setUint32(4, at, true);
  }
  const parts: BlobPart[] = [head];
  const pad = new Uint8Array(1);
  for (const tile of tiles) {
    parts.push(tile as Uint8Array<ArrayBuffer>);
    if (tile.length & 1) parts.push(pad);
  }
  parts.push(directory);
  return new Blob(parts, { type: FLOAT_TIFF_TYPE });
}

/** The floats a pixel of a picture: four unless it says one. */
const samplesOf = (picture: FloatPixels): FloatSamples => picture.samples ?? 4;

/**
 * The picture as a float TIFF (see above), on this thread: the render
 * worker hands its pixels to the file workers instead (`render/files.ts`),
 * which make the same bytes. `big` writes a BigTIFF even when a classic
 * one would hold it (one past 4 GiB always is).
 */
export async function writeFloatTiff(
  picture: FloatPixels,
  options: { big?: boolean } = {},
): Promise<Blob> {
  const { width, height, data } = picture;
  const samples = samplesOf(picture);
  if (data.length !== width * height * samples || !width || !height) {
    throw new Error('These are not the pixels of a picture that size.');
  }
  const tiles: Uint8Array[] = [];
  let top = 0;
  for (const rows of floatTiffBandRows(height)) {
    const from = top * width * samples;
    tiles.push(
      ...(await deflateBand(
        data.subarray(from, from + rows * width * samples),
        width,
        rows,
        samples,
      )),
    );
    top += rows;
  }
  return assembleFloatTiff({ width, height, samples }, tiles, options);
}

/** The directory at `at`, the values that don't fit in their entries after it. */
function directoryOf(
  entries: Entry[],
  at: number,
  big: boolean,
): Uint8Array<ArrayBuffer> {
  const entrySize = big ? 20 : 12;
  const inline = big ? 8 : 4;
  const fixed = (big ? 8 : 2) + entries.length * entrySize + (big ? 8 : 4);
  let size = fixed;
  for (const { type, values } of entries) {
    const bytes = values.length * SIZE[type];
    if (bytes > inline) size += bytes + (bytes & 1);
  }
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  const put = (where: number, type: number, value: number) => {
    if (type === SHORT) view.setUint16(where, value, true);
    else if (type === LONG) view.setUint32(where, value, true);
    else view.setBigUint64(where, BigInt(value), true);
  };
  if (big) view.setBigUint64(0, BigInt(entries.length), true);
  else view.setUint16(0, entries.length, true);
  let far = fixed;
  entries.forEach(({ tag, type, values }, k) => {
    const entry = (big ? 8 : 2) + k * entrySize;
    view.setUint16(entry, tag, true);
    view.setUint16(entry + 2, type, true);
    if (big) view.setBigUint64(entry + 4, BigInt(values.length), true);
    else view.setUint32(entry + 4, values.length, true);
    const valuesAt = entry + (big ? 12 : 8);
    const bytes = values.length * SIZE[type];
    let where = valuesAt;
    if (bytes > inline) {
      where = far;
      put(valuesAt, big ? LONG8 : LONG, at + far);
      far += bytes + (bytes & 1);
    }
    values.forEach((value, i) => {
      put(where + i * SIZE[type], type, value);
    });
  });
  // No next directory: the next offset stays 0.
  return out;
}

/* ---------- reading ---------- */

/** Whether a file is a TIFF, by its first bytes: the app's pixel assets are float TIFFs. */
export async function isFloatTiff(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (head.length < 4) return false;
  const [a, b, c, d] = head;
  return (
    (a === 0x49 && b === 0x49 && (c === 42 || c === 43) && d === 0) ||
    (a === 0x4d && b === 0x4d && c === 0 && (d === 42 || d === 43))
  );
}

/** Bytes `[at, at + length)` of the file; throws when it is shorter. */
async function bytesAt(
  file: Blob,
  at: number,
  length: number,
): Promise<Uint8Array> {
  if (at < 0 || length < 0 || at + length > file.size) throw new Error(DAMAGED);
  return new Uint8Array(await file.slice(at, at + length).arrayBuffer());
}

/**
 * How a float TIFF holds its pixels, read from its directory: what
 * `inflateBand` needs to read a band of it, on any thread.
 */
export type FloatTiffLayout = FloatShape & {
  little: boolean;
  /** 1 none, 8 Deflate. */
  compression: number;
  /** 1 none, 3 floating point. */
  predictor: number;
  /** Tiles, or strips (a piece as wide as the picture). */
  tiled: boolean;
  pieceWidth: number;
  pieceHeight: number;
  /** Pieces across. */
  across: number;
  offsets: number[];
  counts: number[];
};

/** A band of a file to read: its rows and the pieces (tiles, or a strip) that hold them. */
export type FloatTiffBand = { top: number; rows: number; pieces: number[] };

/**
 * A float TIFF's layout (see above). Reads what this writes, and what
 * libtiff makes of it: either byte order, tiles or strips, Deflate or
 * none, Predictor 3 or none, classic or BigTIFF, RGBA or one sample.
 * Throws "damaged" for anything else.
 */
export async function floatTiffLayout(file: Blob): Promise<FloatTiffLayout> {
  try {
    return await layoutOf(file);
  } catch {
    throw new Error(DAMAGED);
  }
}

async function layoutOf(file: Blob): Promise<FloatTiffLayout> {
  const head = await bytesAt(file, 0, Math.min(16, file.size));
  if (head.length < 8) throw new Error(DAMAGED);
  const view = new DataView(head.buffer);
  const order = view.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) throw new Error(DAMAGED);
  const little = order === 0x4949;
  const version = view.getUint16(2, little);
  const big = version === 43;
  if (!big && version !== 42) throw new Error(DAMAGED);
  if (big && (head.length < 16 || view.getUint16(4, little) !== 8)) {
    throw new Error(DAMAGED);
  }
  const directory = big
    ? Number(view.getBigUint64(8, little))
    : view.getUint32(4, little);
  const tags = await readDirectory(file, directory, little, big);
  const values = (tag: number) => tags.get(tag) ?? [];
  const one = (tag: number, fallback?: number) => {
    const value = tags.get(tag)?.[0] ?? fallback;
    if (value === undefined) throw new Error(DAMAGED);
    return value;
  };
  const width = one(TAG.width);
  const height = one(TAG.height);
  const samples = one(TAG.samples);
  const compression = one(TAG.compression, 1);
  const predictor = one(TAG.predictor, 1);
  if (
    !width ||
    !height ||
    (samples !== 1 && samples !== 4) ||
    one(TAG.photometric) !== (samples === 1 ? GRAY : RGB) ||
    one(TAG.planar, 1) !== 1 ||
    values(TAG.bits).length !== samples ||
    values(TAG.bits).some((bits) => bits !== 32) ||
    values(TAG.sampleFormat).length !== samples ||
    values(TAG.sampleFormat).some((format) => format !== 3) ||
    (compression !== 1 && compression !== 8) ||
    (predictor !== 1 && predictor !== 3)
  ) {
    throw new Error(DAMAGED);
  }
  const tiled = tags.has(TAG.tileOffsets);
  const pieceWidth = tiled ? one(TAG.tileWidth) : width;
  const pieceHeight = tiled
    ? one(TAG.tileLength)
    : Math.min(height, one(TAG.rowsPerStrip, height));
  if (!pieceWidth || !pieceHeight) throw new Error(DAMAGED);
  const across = Math.ceil(width / pieceWidth);
  const count = across * Math.ceil(height / pieceHeight);
  const offsets = values(tiled ? TAG.tileOffsets : TAG.stripOffsets);
  const counts = values(tiled ? TAG.tileBytes : TAG.stripBytes);
  if (offsets.length !== count || counts.length !== count) {
    throw new Error(DAMAGED);
  }
  return {
    width,
    height,
    samples,
    little,
    compression,
    predictor,
    tiled,
    pieceWidth,
    pieceHeight,
    across,
    offsets,
    counts,
  };
}

/** The bands of a file, top first: a row of tiles each, or a strip. */
export function floatTiffBands(layout: FloatTiffLayout): FloatTiffBand[] {
  const { height, pieceHeight, across } = layout;
  return Array.from({ length: Math.ceil(height / pieceHeight) }, (_, k) => ({
    top: k * pieceHeight,
    rows: Math.min(pieceHeight, height - k * pieceHeight),
    pieces: Array.from({ length: across }, (_, i) => k * across + i),
  }));
}

/**
 * A band's floats, every bit as written: its rows, `width` × `samples` a
 * row. Into `into` from `at` when given (the whole picture's words), else
 * a band of its own. Throws "damaged" when the file is.
 */
export async function inflateBand(
  file: Blob,
  layout: FloatTiffLayout,
  band: FloatTiffBand,
  into?: { words: Uint32Array; at: number },
  inflate: InflateAtMost = inflateAtMost,
): Promise<Float32Array> {
  const length = layout.width * band.rows * layout.samples;
  const words = into?.words ?? new Uint32Array(length);
  const at = into?.at ?? 0;
  try {
    await inTurn(band.pieces.length, (i) =>
      inflatePiece(file, layout, band, band.pieces[i], words, at, inflate),
    );
  } catch {
    throw new Error(DAMAGED);
  }
  return new Float32Array(words.buffer, words.byteOffset + at * 4, length);
}

/** One piece of a band into the band's words, which start at `at`. */
async function inflatePiece(
  file: Blob,
  layout: FloatTiffLayout,
  band: FloatTiffBand,
  k: number,
  words: Uint32Array,
  at: number,
  inflate: InflateAtMost,
) {
  const { width, samples, little, compression, predictor, pieceWidth } = layout;
  const pixel = samples * 4;
  const left = layout.tiled ? (k % layout.across) * pieceWidth : 0;
  // A tile is whole past the edge; a strip ends with the picture.
  const rows = layout.tiled ? layout.pieceHeight : band.rows;
  const rowBytes = pieceWidth * pixel;
  const expected = rows * rowBytes;
  const stored = await bytesAt(file, layout.offsets[k], layout.counts[k]);
  const bytes = compression === 8 ? await inflate(stored, expected) : stored;
  if (bytes.length < expected) throw new Error(DAMAGED);
  const columns = Math.min(pieceWidth, width - left);
  for (let y = 0; y < band.rows; y++) {
    // The bytes are this reader's own: worked on in place.
    const row = bytes.subarray(y * rowBytes, (y + 1) * rowBytes);
    const to = at + (y * width + left) * samples;
    if (predictor === 3) {
      floatRowWords(row, samples, words, to, columns * samples);
      continue;
    }
    for (let i = 0; i < columns * samples; i++) {
      const b = i * 4;
      words[to + i] = little
        ? (row[b + 3] << 24) | (row[b + 2] << 16) | (row[b + 1] << 8) | row[b]
        : (row[b] << 24) | (row[b + 1] << 16) | (row[b + 2] << 8) | row[b + 3];
    }
  }
}

/**
 * zlib bytes inflated, never past `most` bytes (throws past it): the
 * platform's on this thread, or another's (a window hands it to the
 * engine's file workers).
 */
export type InflateAtMost = (
  bytes: Uint8Array,
  most: number,
) => Promise<Uint8Array>;

/**
 * A float TIFF's pixels (see above), every bit as written: RGBA, or one
 * sample (`samples`: a mask). Inflated on this thread unless `inflate`
 * says where (a window gives the file workers'). The render worker has
 * the file workers read them (`render/files.ts`). Throws "damaged" for a
 * file this can't read.
 */
export async function readFloatTiff(
  file: Blob,
  inflate: InflateAtMost = inflateAtMost,
): Promise<FloatPixels & { samples: FloatSamples }> {
  const layout = await floatTiffLayout(file);
  const { width, height, samples } = layout;
  const data = new Float32Array(width * height * samples);
  const words = new Uint32Array(data.buffer);
  for (const band of floatTiffBands(layout)) {
    await inflateBand(
      file,
      layout,
      band,
      { words, at: band.top * width * samples },
      inflate,
    );
  }
  return { width, height, samples, data };
}

/**
 * The 8-bit engine's RGBA bytes of a picture's floats, each rounded to the
 * nearest byte, cut to 0–1 (`bytesOfFloats`); a mask's one sample is the
 * alpha, over black, as its canvas drew it.
 */
export function rgbaBytesOf(
  picture: FloatPixels,
): Uint8ClampedArray<ArrayBuffer> {
  const { data } = picture;
  if (samplesOf(picture) === 4) return bytesOfFloats(data);
  const out = new Uint8ClampedArray(data.length * 4);
  // A clamped array cuts, rounds (half to even) and makes NaN 0 itself.
  for (let p = 0; p < data.length; p++) out[p * 4 + 3] = data[p] * 255;
  return out;
}

/** The directory at `at`: each tag's values (SHORT, LONG and LONG8 ones). */
async function readDirectory(
  file: Blob,
  at: number,
  little: boolean,
  big: boolean,
): Promise<Map<number, number[]>> {
  const countBytes = await bytesAt(file, at, big ? 8 : 2);
  const countView = new DataView(countBytes.buffer);
  const count = big
    ? Number(countView.getBigUint64(0, little))
    : countView.getUint16(0, little);
  const entrySize = big ? 20 : 12;
  const inline = big ? 8 : 4;
  const list = await bytesAt(file, at + countBytes.length, count * entrySize);
  const view = new DataView(list.buffer);
  const tags = new Map<number, number[]>();
  for (let k = 0; k < count; k++) {
    const entry = k * entrySize;
    const tag = view.getUint16(entry, little);
    const type = view.getUint16(entry + 2, little);
    const size = SIZE[type];
    // Tags of other types are none this reader needs.
    if (!size) continue;
    const n = big
      ? Number(view.getBigUint64(entry + 4, little))
      : view.getUint32(entry + 4, little);
    const valuesAt = entry + (big ? 12 : 8);
    let values = list;
    let from = valuesAt;
    if (n * size > inline) {
      const far = big
        ? Number(view.getBigUint64(valuesAt, little))
        : view.getUint32(valuesAt, little);
      values = await bytesAt(file, far, n * size);
      from = 0;
    }
    const read = new DataView(values.buffer, values.byteOffset);
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      const where = from + i * size;
      out.push(
        size === 2
          ? read.getUint16(where, little)
          : size === 4
            ? read.getUint32(where, little)
            : Number(read.getBigUint64(where, little)),
      );
    }
    tags.set(tag, out);
  }
  return tags;
}
