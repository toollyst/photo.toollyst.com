import { developRaw, packRawPixels, type RawPixels } from '@photo/engine';

import { cdnConfig } from '../config/cdn';
import { canvasToBlob } from './image';

/*
 * Camera RAW files open as PNG: LibRaw (WASM from the CDN, in a worker of
 * its own so the window keeps going) demosaics the sensor's data with the
 * camera's white balance into linear 16-bit sRGB, and the engine develops
 * that into the picture (`developRaw`: exposure, highlights rolled off
 * rather than clipped). The work keeps pointing at the RAW file itself.
 */

/** What LibRaw is asked for: linear 16-bit sRGB, the camera's white balance. */
const SETTINGS = {
  outputBps: 16,
  gamm: [1, 1],
  noAutoBright: true,
  useCameraWb: true,
  outputColor: 1,
  userQual: 3,
  highlight: 0,
};

/**
 * The decoding worker: the module glue imported from the CDN, its threads
 * started from a page-made module that imports the same glue (a worker
 * can't start from another origin's address).
 */
const workerSource = (base: string) => `
const base = ${JSON.stringify(base)};
const thread = URL.createObjectURL(
  new Blob(["import '" + base + "libraw.js';"], { type: 'text/javascript' }),
);
self.onmessage = async ({ data }) => {
  try {
    const { default: create } = await import(base + 'libraw.js');
    const { LibRaw } = await create({ mainScriptUrlOrBlob: thread });
    const raw = new LibRaw();
    raw.open(data, ${JSON.stringify(SETTINGS)});
    const image = raw.imageData();
    if (!image || image.colors !== 3 || image.bits !== 16) {
      throw new Error('LibRaw gave no 16-bit RGB picture.');
    }
    const pixels = new Uint16Array(image.data);
    self.postMessage({ width: image.width, height: image.height, data: pixels }, [pixels.buffer]);
  } catch (error) {
    self.postMessage({ error: String((error && error.message) || error) });
  }
};
`;

/** The RAW's linear pixels, decoded in a worker that ends with it. */
function decode(bytes: Uint8Array): Promise<RawPixels> {
  const url = URL.createObjectURL(
    new Blob([workerSource(cdnConfig.libraw)], { type: 'text/javascript' }),
  );
  const worker = new Worker(url, { type: 'module' });
  return new Promise<RawPixels>((resolve, reject) => {
    worker.onmessage = ({ data }) =>
      data.error ? reject(new Error(data.error)) : resolve(data);
    worker.onerror = (event) => {
      event.preventDefault();
      reject(new Error(event.message || 'The RAW decoder did not load.'));
    };
    worker.postMessage(bytes, [bytes.buffer]);
  }).finally(() => {
    worker.terminate();
    URL.revokeObjectURL(url);
  });
}

/**
 * A RAW file's camera data: its linear 16-bit pixels as a file to keep
 * (`packRawPixels`), which Camera RAW develops again.
 */
export async function rawCameraData(file: Blob): Promise<Blob> {
  const raw = await decode(new Uint8Array(await file.arrayBuffer()));
  return new Blob([packRawPixels(raw)], { type: 'application/octet-stream' });
}

/**
 * A RAW file developed as the PNG the photo opens with. LibRaw hands its
 * pixels over at 16 bits: the photo keeps them (`bits`) for the 32-bit
 * engine (docs/high-bit-pipeline.md, P2), which develops it again.
 */
export async function rawToPng(
  file: Blob,
): Promise<{ blob: Blob; bits: number; original?: undefined }> {
  const raw = await decode(new Uint8Array(await file.arrayBuffer()));
  const canvas = new OffscreenCanvas(raw.width, raw.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas to develop the RAW onto.');
  const pixels = context.createImageData(raw.width, raw.height);
  pixels.data.set(developRaw(raw));
  context.putImageData(pixels, 0, 0);
  return { blob: await canvasToBlob(canvas, 'image/png'), bits: 16 };
}
