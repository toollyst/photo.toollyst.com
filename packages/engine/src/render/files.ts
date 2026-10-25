import {
  assembleFloatTiff,
  type FloatPixels,
  type FloatSamples,
  type FloatShape,
  floatTiffBandRows,
  floatTiffBands,
  floatTiffLayout,
  rgbaBytesOf,
} from '../codecs/float-tiff';
import { type OpenedBytes, openedBytesOf } from '../codecs/opened-file';
import { toWorkingSpace } from '../color/working-space';
import type { FilePortRequest } from '../file-worker/protocol';
import { GivenPorts } from './given-ports';
import type { PixelBytes, WorkerMessage } from './protocol';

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
 */
export async function writePixelFile(
  shape: FloatShape,
  band: (top: number, rows: number) => Float32Array,
): Promise<Blob> {
  const { width, samples } = shape;
  const ports = await files.get();
  let top = 0;
  const bands = floatTiffBandRows(shape.height).map((rows, k) => {
    const floats = band(top, rows);
    top += rows;
    if (
      floats.length !== width * rows * samples ||
      floats.byteOffset !== 0 ||
      floats.byteLength !== floats.buffer.byteLength
    ) {
      throw new Error('A band is a buffer of its own, the band’s size.');
    }
    return files.ask<Uint8Array[]>(
      ports[k % ports.length],
      (id) => ({ id, type: 'deflate', band: floats, width, rows, samples }),
      [floats.buffer],
    );
  });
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
  const ports = await files.get();
  const data = new Float32Array(width * height * samples);
  await Promise.all(
    floatTiffBands(layout).map(async (band, k) => {
      const floats = await files.ask<Float32Array>(
        ports[k % ports.length],
        (id) => ({ id, type: 'inflate', file, layout, band }),
      );
      data.set(floats, band.top * width * samples);
    }),
  );
  return { width, height, samples, data };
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

/**
 * A picture file the person opens that the platform can't decode (TIFF,
 * OpenEXR, a Photoshop file's own picture), read at its own depth and
 * brought to the working space, as the 8-bit engine's bytes with the bits
 * a sample the file had (`codecs/opened-file.ts`). Its Deflate pieces are
 * each inflated by a file worker, as many at once as the workers take:
 * none here, none on the window.
 */
export async function openedFileBytes(file: Blob): Promise<OpenedBytes> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // A piece is a stretch of the file: a slice of the file goes, not a copy.
  const inflate = (piece: Uint8Array, most?: number) =>
    inflatedBytes(
      piece.buffer === bytes.buffer
        ? file.slice(piece.byteOffset, piece.byteOffset + piece.byteLength)
        : new Blob([piece as BlobPart]),
      most,
    );
  return openedBytesOf(bytes, inflate);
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
