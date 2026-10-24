import {
  assembleFloatTiff,
  type FloatPixels,
  type FloatSamples,
  type FloatShape,
  floatTiffBandRows,
  floatTiffBands,
  floatTiffLayout,
} from '../codecs/float-tiff';
import type { FilePortRequest } from '../file-worker/protocol';
import { GivenPorts } from './given-ports';
import type { WorkerMessage } from './protocol';

/*
 * Worker only. The pixels the app keeps are written and read as float
 * TIFFs by the file workers (RT-140), a band of tiles each, over ports the
 * main thread gives on first use: Deflate takes seconds for a large
 * picture, and this worker keeps computing every photo meanwhile. Here the
 * floats are only handed over (transferred, never copied) and the file put
 * together around the tiles that come back; nothing here deflates or
 * inflates. The bytes are the single-thread writer's (`writeFloatTiff`).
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
