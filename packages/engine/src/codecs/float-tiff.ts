import { deflate, inflateAtMost } from './deflate';
import { floatRowWords, predictFloatRow } from './float-picture';

/*
 * The pixels the app makes and keeps (an asset: merged, rasterized or
 * stamped layers, a selection's mask …) as a file, at the 32-bit engine's
 * precision (RT-129): a TIFF of 32-bit IEEE floats, RGBA with straight
 * (unassociated) alpha (SampleFormat 3, ExtraSamples 2), the
 * floating-point predictor (Predictor 3) and Deflate, in 256 × 256 tiles,
 * as Photoshop and libtiff write and read one. Every float comes back bit
 * for bit: values past 0–1, −0, infinities, NaNs with their payloads (the
 * bits are moved as words, never as numbers). A file past 4 GiB is a
 * BigTIFF. Written to a Blob made of its tiles, and read a tile at a time
 * from one, so neither holds the file whole; a tile never inflates past
 * its size. Pure but for the platform's Deflate.
 */

/** The type of the file: a TIFF. */
export const FLOAT_TIFF_TYPE = 'image/tiff';

/** Four floats a pixel, RGBA, row by row, alpha straight. */
export type FloatPixels = { width: number; height: number; data: Float32Array };

/** A side of a tile, in pixels (a multiple of 16, as TIFF asks). */
const TILE = 256;
const SAMPLES = 4;
/** Bytes a pixel: four 32-bit floats. */
const PIXEL = SAMPLES * 4;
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

/**
 * One tile's bytes before Deflate: each row's floats as their bits in
 * planes, each byte the step from the one a pixel before (Predictor 3).
 * Past the picture's edge the tile is zeros.
 */
function tileOf(
  words: Uint32Array,
  width: number,
  height: number,
  left: number,
  top: number,
): Uint8Array {
  const out = new Uint8Array(TILE * TILE * PIXEL);
  const rowWords = new Uint32Array(TILE * SAMPLES);
  // The same words seen as floats: `predictFloatRow` reads their bits.
  const row = new Float32Array(rowWords.buffer);
  const columns = Math.min(TILE, width - left);
  const rows = Math.min(TILE, height - top);
  const rowBytes = TILE * PIXEL;
  for (let y = 0; y < rows; y++) {
    const from = ((top + y) * width + left) * SAMPLES;
    rowWords.set(words.subarray(from, from + columns * SAMPLES));
    predictFloatRow(
      row,
      out.subarray(y * rowBytes, (y + 1) * rowBytes),
      SAMPLES,
    );
  }
  return out;
}

type Entry = { tag: number; type: number; values: number[] };

/**
 * The picture as a float TIFF (see above). `big` writes a BigTIFF even when
 * a classic one would hold it (one past 4 GiB always is).
 */
export async function writeFloatTiff(
  picture: FloatPixels,
  options: { big?: boolean } = {},
): Promise<Blob> {
  const { width, height, data } = picture;
  if (data.length !== width * height * SAMPLES || !width || !height) {
    throw new Error('These are not the pixels of a picture that size.');
  }
  const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
  const across = Math.ceil(width / TILE);
  const down = Math.ceil(height / TILE);
  const tiles = await inTurn(across * down, (k) =>
    deflate(
      tileOf(
        words,
        width,
        height,
        (k % across) * TILE,
        Math.floor(k / across) * TILE,
      ),
    ),
  );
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
  const entries: Entry[] = [
    { tag: TAG.width, type: LONG, values: [width] },
    { tag: TAG.height, type: LONG, values: [height] },
    { tag: TAG.bits, type: SHORT, values: [32, 32, 32, 32] },
    // Adobe's Deflate (zlib).
    { tag: TAG.compression, type: SHORT, values: [8] },
    // RGB.
    { tag: TAG.photometric, type: SHORT, values: [2] },
    { tag: TAG.samples, type: SHORT, values: [SAMPLES] },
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
    // Alpha, not multiplied into the colors.
    { tag: TAG.extraSamples, type: SHORT, values: [2] },
    // IEEE floats.
    { tag: TAG.sampleFormat, type: SHORT, values: [3, 3, 3, 3] },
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
 * A float TIFF's pixels (see above), every bit as written. Reads what this
 * writes, and what libtiff makes of it: either byte order, tiles or
 * strips, Deflate or none, Predictor 3 or none, classic or BigTIFF.
 * Throws "damaged" for anything else.
 */
export async function readFloatTiff(file: Blob): Promise<FloatPixels> {
  try {
    return await readPixels(file);
  } catch {
    throw new Error(DAMAGED);
  }
}

async function readPixels(file: Blob): Promise<FloatPixels> {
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
  const compression = one(TAG.compression, 1);
  const predictor = one(TAG.predictor, 1);
  if (
    !width ||
    !height ||
    one(TAG.samples) !== SAMPLES ||
    one(TAG.photometric) !== 2 ||
    one(TAG.planar, 1) !== 1 ||
    values(TAG.bits).length !== SAMPLES ||
    values(TAG.bits).some((bits) => bits !== 32) ||
    values(TAG.sampleFormat).length !== SAMPLES ||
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
  const data = new Float32Array(width * height * SAMPLES);
  const words = new Uint32Array(data.buffer);
  const rowBytes = pieceWidth * PIXEL;
  await inTurn(count, async (k) => {
    const left = tiled ? (k % across) * pieceWidth : 0;
    const top = tiled ? Math.floor(k / across) * pieceHeight : k * pieceHeight;
    // A tile is whole past the edge; a strip ends with the picture.
    const rows = tiled ? pieceHeight : Math.min(pieceHeight, height - top);
    const expected = rows * rowBytes;
    const stored = await bytesAt(file, offsets[k], counts[k]);
    const bytes =
      compression === 8 ? await inflateAtMost(stored, expected) : stored;
    if (bytes.length < expected) throw new Error(DAMAGED);
    const columns = Math.min(pieceWidth, width - left);
    for (let y = 0; y < Math.min(rows, height - top); y++) {
      // The bytes are this reader's own: worked on in place.
      const row = bytes.subarray(y * rowBytes, (y + 1) * rowBytes);
      const to = ((top + y) * width + left) * SAMPLES;
      if (predictor === 3) {
        floatRowWords(row, SAMPLES, words, to, columns * SAMPLES);
        continue;
      }
      for (let i = 0; i < columns * SAMPLES; i++) {
        const b = i * 4;
        words[to + i] = little
          ? (row[b + 3] << 24) | (row[b + 2] << 16) | (row[b + 1] << 8) | row[b]
          : (row[b] << 24) |
            (row[b + 1] << 16) |
            (row[b + 2] << 8) |
            row[b + 3];
      }
    }
  });
  return { width, height, data };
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
