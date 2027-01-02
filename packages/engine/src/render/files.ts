import {
  type AnswerHead,
  answerFile,
  readAnswerFile,
} from '../codecs/answer-file';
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
  engineBytesOf,
  type OpenedBytes,
  openedBytesOf,
  openedKindOf,
} from '../codecs/opened-file';
import {
  assemblePacked,
  PACKED_ROWS,
  packedLayout,
  type RgbPicture,
  SAMPLES,
} from '../codecs/packed-picture';
import { eachPsdLayer } from '../codecs/psd-float';
import { toWorkingSpace } from '../color/working-space';
import type { FilePortRequest, ReadJob } from '../file-worker/protocol';
import type { Drawn, Half, Halved } from '../retouch/quilt';
import { GivenPorts } from './given-ports';
import { decodeHeifSamples } from './heif-decode';
import { pictureDecoders } from './picture-decoders';
import type { PixelBytes, PsdLayerBytes, WorkerMessage } from './protocol';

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
 * for once it has, while the workers deflate those before it.
 */
export async function writePixelFile(
  shape: FloatShape,
  band: (top: number, rows: number) => Float32Array | Promise<Float32Array>,
): Promise<Blob> {
  const { width, samples } = shape;
  const ports = await files.get();
  let top = 0;
  const bands: Promise<Uint8Array[]>[] = [];
  try {
    for (const [k, rows] of floatTiffBandRows(shape.height).entries()) {
      const floats = await band(top, rows);
      top += rows;
      if (
        floats.length !== width * rows * samples ||
        floats.byteOffset !== 0 ||
        floats.byteLength !== floats.buffer.byteLength
      ) {
        throw new Error('A band is a buffer of its own, the band’s size.');
      }
      bands.push(
        files.ask<Uint8Array[]>(
          ports[k % ports.length],
          (id) => ({ id, type: 'deflate', band: floats, width, rows, samples }),
          [floats.buffer],
        ),
      );
    }
  } catch (error) {
    // The bands asked for already are let go unheard.
    for (const asked of bands) asked.catch(() => {});
    throw error;
  }
  return assembleFloatTiff(shape, (await Promise.all(bands)).flat());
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

/** A picture's RGBA bytes (handed over) as an AVIF, encoded by a file worker; throws when its encoder can't be loaded. */
export async function avifOnFiles(
  {
    data: levels,
    width,
    height,
  }: { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number },
  quality: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const port = await nextPort();
  return files.ask<Uint8Array<ArrayBuffer>>(
    port,
    (id) => ({ id, type: 'avif', levels, width, height, quality }),
    [levels.buffer],
  );
}

/** How many file workers there are to share a computation with; none where there are no workers. */
export const filesBeside = (): Promise<number> =>
  files.get().then(
    (ports) => ports.length,
    () => 0,
  );

/** A band of a picture read through a field by a file worker (`readSteps`): asked for one after the other, bands are read side by side. The band's pixels are handed over. */
export async function readOnFiles(
  job: ReadJob & { part: { data: Uint8ClampedArray<ArrayBuffer> } },
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const port = await nextPort();
  return files.ask<Uint8ClampedArray<ArrayBuffer>>(
    port,
    (id) => ({ id, type: 'read', job }),
    [job.part.data.buffer],
  );
}

/** One of a fill's quilts, chosen by a file worker: asked for one after the other, they are chosen side by side. */
export async function quiltOnFiles(half: Half, of: Drawn): Promise<Halved> {
  const port = await nextPort();
  return files.ask<Halved>(port, (id) => ({ id, type: 'quilt', half, of }));
}

/**
 * RGB bytes as a file that keeps every one (`codecs/packed-picture.ts`),
 * its bands packed by the file workers in turn. The bytes stay the
 * caller's.
 */
export async function packPicture(picture: RgbPicture): Promise<Blob> {
  const { width, height, data } = picture;
  const stride = width * SAMPLES;
  const ports = await files.get();
  const bands: Promise<Uint8Array>[] = [];
  for (let top = 0; top < height; top += PACKED_ROWS) {
    const rows = new Uint8Array(
      data.slice(top * stride, (top + PACKED_ROWS) * stride).buffer,
    );
    bands.push(
      files.ask<Uint8Array>(
        ports[bands.length % ports.length],
        (id) => ({ id, type: 'pack-rows', rows, stride }),
        [rows.buffer],
      ),
    );
  }
  return assemblePacked(picture, await Promise.all(bands));
}

/** Such a file's picture, its bands read by the file workers in turn; throws when it is broken. */
export async function unpackPicture(file: Blob): Promise<RgbPicture> {
  const { width, height, bands } = await packedLayout(file);
  const stride = width * SAMPLES;
  const data = new Uint8ClampedArray(stride * height);
  const ports = await files.get();
  await Promise.all(
    bands.map(async ({ top, rows, at, bytes }, k) => {
      const band = await files.ask<Uint8Array>(
        ports[k % ports.length],
        (id) => ({
          id,
          type: 'unpack-rows',
          file: file.slice(at, at + bytes),
          stride,
          count: rows,
        }),
      );
      data.set(band, top * stride);
    }),
  );
  return { width, height, data };
}

/** Planes a model gave, joined (`codecs/answer-file.ts`), as a file that keeps every bit, packed by a file worker. The bytes stay the caller's. */
export const packAnswer = (head: AnswerHead, bytes: Uint8ClampedArray) =>
  answerFile(head, bytes, deflateOnFiles);

/** Such a file's planes, joined; throws when it is broken. */
export const unpackAnswer = (file: Blob) => readAnswerFile(file, inflatedBytes);

/** A picture file as the browser reads it. */
async function platformBytes(file: Blob): Promise<OpenedBytes> {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error('This is not a picture file that is read here.');
  });
  const { width, height } = picture;
  const context = new OffscreenCanvas(width, height).getContext('2d');
  if (!context) throw new Error('Canvas is not available');
  context.drawImage(picture, 0, 0);
  picture.close();
  const { data } = context.getImageData(0, 0, width, height);
  return { width, height, data, bits: 8 };
}

/**
 * A picture file the person opens that the platform can't decode (TIFF,
 * OpenEXR, a Photoshop file's own picture, Targa, DICOM, and by a decoder
 * from the CDN a HEIC or AVIF of more than 8 bits, JPEG XL and JPEG 2000:
 * `heif-decode.ts`, `picture-decoders.ts`), read at its own depth and
 * brought to the working space, as the 8-bit engine's bytes with the bits
 * a sample the file had (`codecs/opened-file.ts`). Its Deflate pieces are
 * each inflated by a file worker, as many at once as the workers take:
 * none here, none on the window.
 */
export async function openedFileBytes(file: Blob): Promise<OpenedBytes> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // A BMP, or what was named as another kind than it is: the browser's to read.
  if (!openedKindOf(bytes)) return platformBytes(file);
  return openedBytesOf(bytes, pieceInflate(file, bytes), {
    heif: decodeHeifSamples,
    ...pictureDecoders,
  });
}

/** Inflates pieces of `file` on the file workers. A piece that is a stretch of it goes as a slice, not a copy. */
const pieceInflate =
  (file: Blob, bytes: Uint8Array) => (piece: Uint8Array, most?: number) =>
    inflatedBytes(
      piece.buffer === bytes.buffer
        ? file.slice(piece.byteOffset, piece.byteOffset + piece.byteLength)
        : new Blob([piece as BlobPart]),
      most,
    );

/**
 * Each layer record of a Photoshop file in the file's order, its colors
 * brought from the file's mode and profile into the working space: bytes
 * for an 8-bit file, else floats; null for one without pixels.
 */
export async function psdLayerPixels(
  file: Blob,
): Promise<(PsdLayerBytes | null)[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const layers: (PsdLayerBytes | null)[] = [];
  for await (const { picture } of eachPsdLayer(
    bytes,
    pieceInflate(file, bytes),
  )) {
    if (!picture) {
      layers.push(null);
      continue;
    }
    const { width, height } = picture;
    const data =
      (picture.bits ?? 8) > 8
        ? (toWorkingSpace(picture).data as Float32Array<ArrayBuffer>)
        : engineBytesOf(picture).data;
    layers.push({ width, height, data });
  }
  return layers;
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
