import type { Deflater, DeflateStream } from '../codecs/deflate';
import { HELD_BYTES } from '../codecs/float-bands';
import type { FloatPicture } from '../codecs/float-picture';
import { floatsOfBytes } from '../codecs/float-rows';
import {
  assembleFloatTiff,
  type FloatPixels,
  type FloatSamples,
  type FloatShape,
  type FloatTiffLayout,
  floatTiffBandRows,
  floatTiffBands,
  floatTiffLayout,
  rgbaBytesOf,
} from '../codecs/float-tiff';
import {
  decodeOpened,
  type OpenedBytes,
  openedBytesOf,
  openedKindOf,
} from '../codecs/opened-file';
import { pngBits } from '../codecs/picture-size';
import { decodePngFloat } from '../codecs/png-float';
import {
  decodeTiff,
  decodeTiffInk,
  type Inflate,
  type InkPicture,
  LowerPrecision,
} from '../codecs/tiff';
import { TiffPieces } from '../codecs/tiff-file';
import { toWorkingSpace } from '../color/working-space';
import {
  type FilePortRequest,
  REFERENCE_GONE,
  STREAM_GONE,
} from '../file-worker/protocol';
import { aligner, IDENTITY, type Warp } from '../stack/align';
import { GivenPorts } from './given-ports';
import { decodeHeifSamples } from './heif-decode';
import type { PixelBytes, StreamStep, WorkerMessage } from './protocol';

/*
 * Worker only. The pixels the app keeps are written and read as float
 * TIFFs by the file workers (RT-140), a band of tiles each, over ports the
 * main thread gives on first use: Deflate takes seconds for a large
 * picture, and this worker keeps computing every photo meanwhile. Here the
 * floats are only handed over (transferred, never copied) and the file put
 * together around the tiles that come back; nothing here deflates or
 * inflates. The bytes are the single-thread writer's (`writeFloatTiff`).
 * The other Deflate on files of any size goes to them too: the person's
 * TIFFs and ZIPs the window opens, the PNGs and PDFs this worker writes.
 * So do the stack's alignments, a photo a worker at once (`alignerOnFiles`).
 */

let post: ((message: WorkerMessage) => void) | null = null;
const files = new GivenPorts<FilePortRequest>(
  () => {
    post?.({ type: 'file-ports' });
    return Boolean(post);
  },
  'Saving the pixels stopped. Try again.',
  'Pixel files are not available here.',
);

/** Set by the worker: how messages reach the main thread. */
export function connectFiles(send: (message: WorkerMessage) => void) {
  post = send;
}

/** The main thread's answer to `file-ports`: a port to each file worker. */
export function filePorts(ports: MessagePort[]) {
  files.given(ports);
}

/** A file worker stopped: what was asked of them fails, the next use starts them again. */
export function filesLost() {
  files.lost();
}

/**
 * Pixels as a float TIFF: `band(rows, top)` gives each band's floats, top
 * first (`rows` rows of `width` × `samples`), each a buffer of its own that
 * goes to a file worker as it is made. Bands go round the workers in turn.
 * A band may come later (read off the GPU, `floatsOf`): the next is asked
 * for once it has, while the workers deflate those before it. At most
 * `held` bytes of floats are out at once (a band alone may be more): the
 * next waits for the first of them. The tiles go into the file in order,
 * a band behind one still being deflated counted as out, and are handed
 * to the browser every `part` bytes, so neither the floats nor the tiles
 * grow with the picture.
 */
export async function writePixelFile(
  shape: FloatShape,
  band: (top: number, rows: number) => Float32Array | Promise<Float32Array>,
  { held = HELD_BYTES, part }: { held?: number; part?: number } = {},
): Promise<Blob> {
  const { width, samples } = shape;
  const tiles = new TiffPieces(part);
  /** Each band out, in order: done once its tiles are in the file. */
  const out: Promise<void>[] = [];
  let bytesOut = 0;
  let before: Promise<void> = Promise.resolve();
  let top = 0;
  for (const [k, rows] of floatTiffBandRows(shape.height).entries()) {
    const size = width * rows * samples * 4;
    while (bytesOut && bytesOut + size > held) await out.shift();
    const floats = await band(top, rows);
    top += rows;
    if (
      floats.length !== width * rows * samples ||
      floats.byteOffset !== 0 ||
      floats.byteLength !== floats.buffer.byteLength
    ) {
      throw new Error('A band is a buffer of its own, the band’s size.');
    }
    const ports = await files.get();
    const asked = files.ask<Uint8Array[]>(
      ports[k % ports.length],
      (id) => ({ id, type: 'deflate', band: floats, width, rows, samples }),
      [floats.buffer],
    );
    bytesOut += size;
    before = Promise.all([asked, before]).then(([made]) => {
      for (const tile of made) tiles.add(tile);
      bytesOut -= size;
    });
    // Heard when its turn comes, or let go when another fails first.
    before.catch(() => {});
    out.push(before);
  }
  await before;
  return assembleFloatTiff(shape, tiles);
}

/**
 * A float TIFF's pixels, every bit as written (RGBA, or one sample: a
 * mask), its bands read by the file workers in turn.
 */
export async function readPixelFile(
  file: Blob,
): Promise<FloatPixels & { samples: FloatSamples }> {
  const layout = await floatTiffLayout(file);
  const { width, height, samples } = layout;
  const data = new Float32Array(width * height * samples);
  await readPixelBands(file, layout, (floats, top) =>
    data.set(floats, top * width * samples),
  );
  return { width, height, samples, data };
}

/** Takes a band of a pixel file's floats: its rows from `top`. */
export type PixelBand = (
  floats: Float32Array,
  top: number,
  rows: number,
) => void;

/**
 * A float TIFF's bands, every bit as written, each handed on as a file
 * worker reads it (in any order: `top` is its first row), so no one array
 * holds the picture: what goes up to the GPU a band at a time
 * (`assets.ts`'s `pictureOfAssetFile`). `start` hears the file's shape
 * first and gives what the bands go into and what takes them; that is
 * given back once every band has gone in.
 */
export async function readPixelFileBands<T>(
  file: Blob,
  start: (shape: FloatShape) => [T, PixelBand],
): Promise<T> {
  const layout = await floatTiffLayout(file);
  const { width, height, samples } = layout;
  const [made, band] = start({ width, height, samples });
  await readPixelBands(file, layout, band);
  return made;
}

async function readPixelBands(
  file: Blob,
  layout: FloatTiffLayout,
  each: PixelBand,
) {
  const ports = await files.get();
  await Promise.all(
    floatTiffBands(layout).map(async (band, k) => {
      const floats = await files.ask<Float32Array>(
        ports[k % ports.length],
        (id) => ({ id, type: 'inflate', file, layout, band }),
      );
      each(floats, band.top, band.rows);
    }),
  );
}

/** Turns round the file workers, for questions that come one at a time. */
let turn = 0;

async function nextPort(): Promise<MessagePort> {
  const ports = await files.get();
  return ports[turn++ % ports.length];
}

/** Each alignment's key: a reference the workers work out once. */
let aligning = 0;

/** A word mixed into a MurmurHash3 lane `h` by its constants `c1`, `c2`. */
const murmur = (h: number, word: number, c1: number, c2: number) => {
  let k = Math.imul(word, c1);
  k = Math.imul((k << 15) | (k >>> 17), c2);
  h ^= k;
  h = (h << 13) | (h >>> 19);
  return (Math.imul(h, 5) + 0xe6546b64) | 0;
};

/** MurmurHash3's last mix: each bit of `h` reaches every bit. */
const finish = (h: number, length: number) => {
  h ^= length;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return h ^ (h >>> 16);
};

/**
 * A gray picture's key: its size and every float's bits, in two
 * MurmurHash3 lanes of their own seeds and constants (64 bits, 16 hex
 * characters), each bit of each word reaching every bit of the key.
 */
export function grayKey(
  gray: Float32Array,
  width: number,
  height: number,
): string {
  const bits = new Uint32Array(gray.buffer, gray.byteOffset, gray.length);
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < bits.length; i++) {
    a = murmur(a, bits[i], 0xcc9e2d51, 0x1b873593);
    b = murmur(b, bits[i], 0x85ebca77, 0xc2b2ae3d);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return `${width}x${height}:${hex(finish(a, bits.length))}${hex(finish(b, bits.length))}`;
}

/** The ports whose workers were asked to warm up (`warmAligners`). */
const warmed = new WeakSet<MessagePort>();

/**
 * Starts the file workers if they are not yet and has each line up two
 * small made-up pictures (`warmUpAligner`), so the photos a merge lines up
 * next do not wait for the code to compile: asked as soon as a document
 * holds a layer that lines photos up (`linesUp`), never when the engine
 * starts (nothing for those who do not merge).
 */
export function warmAligners() {
  if (!post) return;
  files.get().then(
    (ports) => {
      for (const port of ports) {
        if (warmed.has(port)) continue;
        warmed.add(port);
        files
          .ask(port, (id) => ({ id, type: 'warm' }))
          .catch(() => warmed.delete(port));
      }
    },
    () => {},
  );
}

/**
 * The warps found, by the two grays' keys: alignment is a function of the
 * two pictures alone, so the same two line up the same, found once (a
 * preview, and every run after an edit that leaves the shots as they
 * were); the warps bit for bit. The newest `WARPS_KEPT`.
 */
const warpsFound = new Map<string, Promise<Warp | null>>();
const WARPS_KEPT = 4096;

/**
 * The gray keys of pictures whose small copies were lined up, by the
 * copy's size: a picture is never changed once made, so its copy is read
 * back and hashed once. One read back from the disk is another picture,
 * hashed again.
 */
let grayKeys = new WeakMap<object, Map<string, string>>();

/** The key of `picture`'s gray copy of that size, when it was hashed before. */
export const knownGrayKey = (
  picture: object,
  width: number,
  height: number,
): string | null => grayKeys.get(picture)?.get(`${width}x${height}`) ?? null;

/** The key of `picture`'s gray copy, known from now on. */
export function keyGray(
  picture: object,
  gray: Float32Array,
  width: number,
  height: number,
): string {
  const key = grayKey(gray, width, height);
  if (!keeping) return key;
  const sizes = grayKeys.get(picture) ?? new Map<string, string>();
  sizes.set(`${width}x${height}`, key);
  grayKeys.set(picture, sizes);
  return key;
}

let keeping = true;

/**
 * For a bench: with false, what was found is forgotten and nothing is
 * kept from now on, so each alignment is a first one, a shot given twice
 * too; with true, found once again.
 */
export function keepWarpsFound(keep: boolean) {
  keeping = keep;
  if (keep) return;
  warpsFound.clear();
  grayKeys = new WeakMap();
}

/** The warp found before for these two grays' keys. */
export function warpFound(
  referenceKey: string,
  key: string,
): Promise<Warp | null> | null {
  const both = `${referenceKey} ${key}`;
  const found = warpsFound.get(both);
  if (!found) return null;
  // The newest again.
  warpsFound.delete(both);
  warpsFound.set(both, found);
  return found;
}

/**
 * Lines photos up with `reference` (gray, `width` × `height`): the warp
 * for each moving photo given (gray, its size), null where nothing moved:
 * `stack/align.ts`'s `aligner`, a photo a file worker, each sent as it is
 * given, as many at once as there are workers (each works the reference
 * out once, faster than it could be handed the points another worked
 * out). Where there are no workers to ask (a test's thread), here, one
 * after another; the warps are the same. Two grays lined up before are
 * not again (`warpsFound`); each one's key, when known, is not worked out
 * again.
 */
export function alignerOnFiles(
  reference: Float32Array,
  width: number,
  height: number,
  referenceKey = grayKey(reference, width, height),
): (moving: Float32Array, key?: string) => Promise<Warp | null> {
  const align = lineUpOnFiles(reference, width, height);
  return (moving, key = grayKey(moving, width, height)) => {
    const found = warpFound(referenceKey, key);
    if (found) return found;
    const warp = align(moving);
    if (!keeping) return warp;
    const both = `${referenceKey} ${key}`;
    warpsFound.set(both, warp);
    warp.catch(() => warpsFound.delete(both));
    for (const old of warpsFound.keys()) {
      if (warpsFound.size <= WARPS_KEPT) break;
      warpsFound.delete(old);
    }
    return warp;
  };
}

/** `alignerOnFiles`' alignments, each worked out. */
function lineUpOnFiles(
  reference: Float32Array,
  width: number,
  height: number,
): (moving: Float32Array) => Promise<Warp | null> {
  if (!post) {
    let align: ((moving: Float32Array) => Warp) | null = null;
    return async (moving) => {
      align ??= aligner(reference, width, height);
      const warp = align(moving);
      return warp === IDENTITY ? null : warp;
    };
  }
  const key = ++aligning;
  // The reference to each worker once, as soon as it is known: each works
  // it out while the moving photos' grays are still being made, and the
  // questions carry only those (on a port, in order after it).
  const given = new Map<MessagePort, Promise<unknown>>();
  const give = (port: MessagePort) => {
    let sent = given.get(port);
    if (!sent) {
      sent = files.ask(port, (id) => ({
        id,
        type: 'reference',
        key,
        reference,
        width,
        height,
      }));
      sent.catch(() => given.delete(port));
      given.set(port, sent);
    }
    return sent;
  };
  files.get().then(
    (ports) => {
      for (const port of ports) give(port).catch(() => {});
    },
    () => {},
  );
  const ask = (port: MessagePort, moving: Float32Array) => {
    give(port).catch(() => {});
    return files.ask<Warp | null>(port, (id) => ({
      id,
      type: 'align',
      key,
      moving,
    }));
  };
  return async (moving) => {
    const port = await nextPort();
    try {
      return await ask(port, moving);
    } catch (error) {
      // Let go there for newer ones (a worker keeps a few): given again.
      if (!(error instanceof Error) || error.message !== REFERENCE_GONE) {
        throw error;
      }
      given.delete(port);
      return ask(port, moving);
    }
  };
}

/**
 * A Deflate stream inflated by a file worker: zlib, or raw Deflate (a
 * ZIP's file) when `raw`; null as soon as it inflates past `most` bytes.
 * One stream is one worker's: it can't be cut in pieces.
 */
export async function inflateOnFiles(
  file: Blob,
  options: { raw?: boolean; most?: number } = {},
): Promise<Blob | null> {
  const port = await nextPort();
  return files.ask<Blob | null>(port, (id) => ({
    id,
    type: 'unpack',
    file,
    raw: options.raw ?? false,
    ...(options.most === undefined ? {} : { most: options.most }),
    bytes: false,
  }));
}

/**
 * A zlib stream's bytes, inflated by a file worker (an `Inflate`'s, for a
 * file's pieces), never past `most` bytes when given (RT-151).
 */
async function inflatedBytes(file: Blob, most?: number): Promise<Uint8Array> {
  const port = await nextPort();
  const bytes = await files.ask<Uint8Array | null>(port, (id) => ({
    id,
    type: 'unpack',
    file,
    raw: false,
    ...(most === undefined ? {} : { most }),
    bytes: true,
  }));
  if (!bytes) throw new Error('It inflates past its size.');
  return bytes;
}

/**
 * Bytes compressed as zlib by a file worker, the very bytes `deflate`
 * makes: a `Deflate` for a picture's one stream (a PNG's, a PDF's), which
 * would hold this worker seconds. Bytes that are their buffer's own are
 * handed over (the caller's are emptied); others are copied first.
 */
export async function deflateOnFiles(bytes: Uint8Array): Promise<Uint8Array> {
  const own =
    bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
      ? (bytes as Uint8Array<ArrayBuffer>)
      : bytes.slice();
  const port = await nextPort();
  return files.ask<Uint8Array>(
    port,
    (id) => ({ id, type: 'pack', bytes: own }),
    [own.buffer],
  );
}

/** Each stream's key: its worker's own name for it. */
let streaming = 0;

/**
 * One zlib stream made by a file worker a piece at a time
 * (`deflateStream` there), for a picture's stream too large to hold: every
 * piece to the same worker, by its place among them, so a piece after the
 * workers stopped finds a new worker, which says it does not know the
 * stream.
 */
export function deflateStreamOnFiles(): DeflateStream {
  const key = ++streaming;
  const place = turn++;
  const ask = async (
    request:
      | { type: 'stream-open' }
      | { type: 'stream-push'; bytes: Uint8Array<ArrayBuffer> }
      | { type: 'stream-finish' }
      | { type: 'stream-abort' },
  ) => {
    const ports = await files.get();
    return files.ask<Uint8Array>(
      ports[place % ports.length],
      (id) => ({ id, key, ...request }),
      'bytes' in request ? [request.bytes.buffer] : [],
    );
  };
  let opened: Promise<unknown> | null = null;
  const open = () => {
    opened ??= ask({ type: 'stream-open' });
    return opened;
  };
  return {
    async push(bytes) {
      await open();
      const own =
        bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
          ? (bytes as Uint8Array<ArrayBuffer>)
          : bytes.slice();
      return ask({ type: 'stream-push', bytes: own });
    },
    async finish() {
      await open();
      return ask({ type: 'stream-finish' });
    },
    abort() {
      // Never opened, or already gone with its worker: nothing to let go.
      opened?.then(() => ask({ type: 'stream-abort' })).catch(() => {});
    },
  };
}

/** The window's streams on the file workers, by its keys (`deflate-stream`). */
const windowStreams = new Map<number, DeflateStream>();

/** One step of a stream of the window's; what came out, null when nothing can. */
export async function windowStream(
  key: number,
  step: StreamStep,
): Promise<Uint8Array | null> {
  if (step.do === 'open') {
    windowStreams.set(key, deflateStreamOnFiles());
    return null;
  }
  const stream = windowStreams.get(key);
  if (step.do === 'abort') {
    windowStreams.delete(key);
    stream?.abort();
    return null;
  }
  // The render worker was started again since it was opened.
  if (!stream) throw new Error(STREAM_GONE);
  if (step.do === 'push') return stream.push(step.bytes);
  windowStreams.delete(key);
  return stream.finish();
}

/** Compresses on the file workers. */
export const filesDeflater: Deflater = {
  pack: deflateOnFiles,
  open: deflateStreamOnFiles,
};

/**
 * A picture file the person opens that the platform can't decode (TIFF,
 * OpenEXR, a Photoshop file's own picture, a HEIC or AVIF of more than 8
 * bits: its decoder from the CDN, `heif-decode.ts`), read at its own depth and
 * brought to the working space, as the 8-bit engine's bytes with the bits
 * a sample the file had (`codecs/opened-file.ts`). Its Deflate pieces are
 * each inflated by a file worker, as many at once as the workers take:
 * none here, none on the window.
 */
export async function openedFileBytes(file: Blob): Promise<OpenedBytes> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return openedBytesOf(bytes, inflateIn(file, bytes), decodeHeifSamples);
}

/** Inflates a stretch of `file`'s `bytes` on the file workers: a slice of the file goes, not a copy. */
const inflateIn =
  (file: Blob, bytes: Uint8Array) => (piece: Uint8Array, most?: number) =>
    inflatedBytes(
      piece.buffer === bytes.buffer
        ? file.slice(piece.byteOffset, piece.byteOffset + piece.byteLength)
        : new Blob([piece as BlobPart]),
      most,
    );

/**
 * A picture file the engine reads itself, its colors as the file holds
 * them: floats in the file's own space (to bring into the working space),
 * or a CMYK TIFF's ink with the file to read it again from.
 */
export type FileColors =
  | { floats: FloatPicture; ink?: undefined }
  | {
      ink: InkPicture;
      floats?: undefined;
      bytes: Uint8Array;
      inflate: Inflate;
    };

/**
 * A picture file the engine reads itself at its own depth (a TIFF, an
 * OpenEXR, a Photoshop file, a PNG of more than 8 bits a sample; a CMYK
 * TIFF's ink at 8 or 16 bits), its Deflate pieces inflated by the file
 * workers. Null for a file the platform decodes as it is (8 bits: a JPEG,
 * a WebP, an 8-bit PNG). A TIFF neither full-precision reader takes (a
 * palette …) comes at 8 bits, as before.
 */
export async function colorsOfFile(file: Blob): Promise<FileColors | null> {
  const start = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const deep = (pngBits(start) ?? 8) > 8;
  // An ISO box file (HEIC, AVIF) is one only past 8 bits: its boxes say.
  const boxes = String.fromCharCode(...start.subarray(4, 8)) === 'ftyp';
  if (!openedKindOf(start) && !deep && !boxes) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (boxes && !openedKindOf(bytes)) return null;
  const inflate = inflateIn(file, bytes);
  if (deep) return { floats: await decodePngFloat(bytes, inflate) };
  try {
    return { floats: await decodeOpened(bytes, inflate, decodeHeifSamples) };
  } catch (error) {
    if (!(error instanceof LowerPrecision)) throw error;
  }
  try {
    return { ink: await decodeTiffInk(bytes, inflate), bytes, inflate };
  } catch (error) {
    if (!(error instanceof LowerPrecision)) throw error;
  }
  const { width, height, data, bits } = await decodeTiff(bytes, inflate);
  return { floats: { width, height, data: floatsOfBytes(data), bits } };
}

/**
 * A file's colors in the working space (extended sRGB, unclamped) worked
 * out on this thread, for a picture the GPU doesn't take at once: ink is
 * shown at 8 bits through its profile's tables, as the 8-bit engine
 * does. The GPU engine takes them otherwise (`render/opened.ts`).
 */
export async function floatsOfColors(
  colors: FileColors,
): Promise<FloatPicture> {
  if (colors.floats) return toWorkingSpace(colors.floats);
  const { width, height, data, bits } = await decodeTiff(
    colors.bytes,
    colors.inflate,
  );
  return { width, height, data: floatsOfBytes(data), bits };
}

/**
 * A float TIFF's straight RGBA bytes, for the window (`read-pixel-file`):
 * read by the file workers, a mask's one sample as its alpha over black.
 */
export async function pixelBytesOf(file: Blob): Promise<PixelBytes> {
  const pixels = await readPixelFile(file);
  return {
    width: pixels.width,
    height: pixels.height,
    data: rgbaBytesOf(pixels),
  };
}

/**
 * Floats the window read at their own depth as a float TIFF
 * (`write-float-file`): one a pixel as they are (a mask), or RGBA brought
 * from the file's `profile` (and `linear` light) into the working space,
 * as the app's pixels are kept.
 */
export async function pixelFileOfFloats(picture: {
  width: number;
  height: number;
  samples: FloatSamples;
  data: Float32Array;
  profile?: Uint8Array;
  linear?: boolean;
}): Promise<Blob> {
  const { width, height, samples, profile, linear } = picture;
  if (picture.data.length !== width * height * samples) {
    throw new Error('These floats are not the picture’s size.');
  }
  const data =
    samples === 4 && (profile || linear)
      ? toWorkingSpace({ width, height, data: picture.data, profile, linear })
          .data
      : picture.data;
  return writePixelFile({ width, height, samples }, (top, rows) =>
    data.slice(top * width * samples, (top + rows) * width * samples),
  );
}

/**
 * The window's bytes as a float TIFF (`write-pixel-file`): RGBA, or one a
 * pixel (a mask's alpha), each byte / 255 as `floatsOfBytes`.
 */
export async function pixelFileOfBytes(
  width: number,
  height: number,
  samples: FloatSamples,
  data: Uint8ClampedArray,
): Promise<Blob> {
  if (data.length !== width * height * samples) {
    throw new Error('These bytes are not the picture’s size.');
  }
  return writePixelFile({ width, height, samples }, (top, rows) => {
    const from = top * width * samples;
    const out = new Float32Array(width * rows * samples);
    for (let i = 0; i < out.length; i++) out[i] = data[from + i] / 255;
    return out;
  });
}
