import {
  developRaw,
  isSmallRaw,
  packRawPixels,
  type RawPixels,
  renderEngine,
  unpackRawPixels,
} from '@photo/engine';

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
self.onmessage = async ({ data: { bytes, asFile } }) => {
  try {
    const { default: create } = await import(base + 'libraw.js');
    const { LibRaw } = await create({ mainScriptUrlOrBlob: thread });
    const raw = new LibRaw();
    raw.open(bytes, ${JSON.stringify(SETTINGS)});
    const image = raw.imageData();
    if (!image || image.colors !== 3 || image.bits !== 16) {
      throw new Error('LibRaw gave no 16-bit RGB picture.');
    }
    const { width, height } = image;
    const pixels = new Uint16Array(image.data);
    if (asFile) self.postMessage({ width, height, data: new Blob([pixels]) });
    else self.postMessage({ width, height, data: pixels }, [pixels.buffer]);
  } catch (error) {
    self.postMessage({ error: String((error && error.message) || error) });
  }
};
`;

/** The RAW file isn't where it was, or the device won't read it any more. */
export class RawFileGone extends Error {}

/** What the worker gives: the pixels, or (`asFile`) them as a file, which only the worker's thread made. */
type Decoded<Data> = { width: number; height: number; data: Data };

/** The RAW's linear pixels, decoded in a worker that ends with it. */
async function decode(file: Blob): Promise<RawPixels>;
async function decode(file: Blob, asFile: true): Promise<Decoded<Blob>>;
async function decode(
  file: Blob,
  asFile = false,
): Promise<Decoded<Blob | Uint16Array>> {
  const bytes = new Uint8Array(
    await file.arrayBuffer().catch((error) => {
      throw new RawFileGone(String(error));
    }),
  );
  const url = URL.createObjectURL(
    new Blob([workerSource(cdnConfig.libraw)], { type: 'text/javascript' }),
  );
  const worker = new Worker(url, { type: 'module' });
  return new Promise<Decoded<Blob | Uint16Array>>((resolve, reject) => {
    worker.onmessage = ({ data }) =>
      data.error ? reject(new Error(data.error)) : resolve(data);
    worker.onerror = (event) => {
      event.preventDefault();
      reject(new Error(event.message || 'The RAW decoder did not load.'));
    };
    worker.postMessage({ bytes, asFile }, [bytes.buffer]);
  }).finally(() => {
    worker.terminate();
    URL.revokeObjectURL(url);
  });
}

/** Whether it stands in for a RAW that is away: the camera data made small, kept with its work. */
const isSmall = async (file: Blob) =>
  isSmallRaw(
    new Uint8Array(
      await file
        .slice(0, 32)
        .arrayBuffer()
        .catch(() => new ArrayBuffer(0)),
    ),
  );

async function fromSmall(file: Blob): Promise<RawPixels> {
  const linear = await renderEngine.largeRaw(file);
  const raw = unpackRawPixels(await linear.arrayBuffer());
  if (!raw) throw new Error('The small copy is damaged.');
  return raw;
}

/**
 * A RAW file's camera data: its linear 16-bit pixels as a file to keep
 * (`packRawPixels`), which Camera RAW develops again. The worker makes the
 * file of them (24 MP: 145 MB); the window only puts its start before it,
 * so it never stops. Throws `RawFileGone` when the file can't be read.
 */
export async function rawCameraData(file: Blob): Promise<Blob> {
  if (await isSmall(file)) return renderEngine.largeRaw(file);
  const { width, height, data } = await decode(file, true);
  const head = packRawPixels({ width, height, data: new Uint16Array(0) });
  return new Blob([head, data], { type: 'application/octet-stream' });
}

/**
 * A RAW file developed as the PNG the photo opens with. LibRaw hands its
 * pixels over at 16 bits: the photo keeps them (`bits`) for the 32-bit
 * engine (docs/high-bit-pipeline.md, P2), which develops it again.
 */
export async function rawToPng(
  file: Blob,
): Promise<{ blob: Blob; bits: number; original?: undefined }> {
  const raw = (await isSmall(file))
    ? await fromSmall(file)
    : await decode(file);
  const canvas = new OffscreenCanvas(raw.width, raw.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas to develop the RAW onto.');
  const pixels = context.createImageData(raw.width, raw.height);
  pixels.data.set(developRaw(raw));
  context.putImageData(pixels, 0, 0);
  return { blob: await canvasToBlob(canvas, 'image/png'), bits: 16 };
}
