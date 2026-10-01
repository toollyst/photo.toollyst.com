import { createCanvas } from '../../render/canvas';
import type { RenderContext } from '../define';

/*
 * Worker only. Finds the main subject with U²-Netp (4.5 MB, Apache-2.0), run
 * by ONNX Runtime Web on the CPU so it works on every device. Both load from
 * public CDNs the first time a cutout runs, never from our host.
 */

const ORT_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.0/dist/';
/** Pinned to a commit so the weights can't change under us. */
const MODEL_URL =
  'https://huggingface.co/BritishWerewolf/U-2-Netp/resolve/7112208dbac3a3642496c8d54e2f0f9bb3dc1dc8/onnx/model.onnx';
const MODEL_CACHE = 'toollyst-models-v1';

/** The model sees the photo at this size, and returns a mask of the same size. */
export const MASK_SIZE = 320;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

type Tensor = { data: Float32Array };
type Session = {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, unknown>): Promise<Record<string, Tensor>>;
};
type Ort = {
  env: { logLevel?: string; wasm: { wasmPaths?: string; numThreads?: number } };
  InferenceSession: { create(model: Uint8Array): Promise<Session> };
  Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => unknown;
};

/**
 * Kept with the Cache API, so later visits skip the download. The CDN answers
 * with short-lived signed redirects, which the HTTP cache can't reuse.
 */
async function fetchModel(): Promise<ArrayBuffer> {
  const cache = await caches.open(MODEL_CACHE).catch(() => null);
  const hit = await cache?.match(MODEL_URL).catch(() => undefined);
  if (hit) return hit.arrayBuffer();
  const response = await fetch(MODEL_URL);
  if (!response.ok) throw new Error('download failed');
  await cache?.put(MODEL_URL, response.clone()).catch(() => undefined);
  return response.arrayBuffer();
}

let loading: Promise<{ ort: Ort; session: Session }> | null = null;

function load(status: RenderContext['status']) {
  loading ??= (async () => {
    status('Loading the background remover…');
    const ort: Ort = await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ `${ORT_BASE}ort.wasm.min.mjs`
    );
    ort.env.wasm.wasmPaths = ORT_BASE;
    // Threads need cross-origin isolation, which a static host can't promise.
    ort.env.wasm.numThreads = 1;
    ort.env.logLevel = 'error';
    const model = await fetchModel();
    return {
      ort,
      session: await ort.InferenceSession.create(new Uint8Array(model)),
    };
  })().catch(() => {
    // Let the next run try again, e.g. once the connection is back.
    loading = null;
    throw new Error(
      'Couldn’t load the background remover. Check your connection and try again.',
    );
  });
  return loading;
}

/** How likely each pixel belongs to the subject, 0–1, at MASK_SIZE × MASK_SIZE. */
export async function subjectMask(
  input: ImageBitmap,
  status: RenderContext['status'],
): Promise<Float32Array> {
  const { ort, session } = await load(status);
  status('Finding the subject…');
  const [, context] = createCanvas(MASK_SIZE, MASK_SIZE);
  context.drawImage(input, 0, 0, MASK_SIZE, MASK_SIZE);
  const { data } = context.getImageData(0, 0, MASK_SIZE, MASK_SIZE);
  const count = MASK_SIZE * MASK_SIZE;
  const pixels = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) {
      pixels[c * count + i] = (data[i * 4 + c] / 255 - MEAN[c]) / STD[c];
    }
  }
  const outputs = await session.run({
    [session.inputNames[0]]: new ort.Tensor('float32', pixels, [
      1,
      3,
      MASK_SIZE,
      MASK_SIZE,
    ]),
  });
  const raw = outputs[session.outputNames[0]].data;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < count; i++) {
    min = Math.min(min, raw[i]);
    max = Math.max(max, raw[i]);
  }
  const range = max - min || 1;
  const mask = new Float32Array(count);
  for (let i = 0; i < count; i++) mask[i] = (raw[i] - min) / range;
  return mask;
}

/** The model runs once per input, whichever layer asks: a cutout or a mask. */
const masks = new WeakMap<ImageBitmap, Promise<Float32Array>>();

/** `subjectMask`, remembered for this input. */
export function cachedSubjectMask(
  input: ImageBitmap,
  status: RenderContext['status'],
): Promise<Float32Array> {
  let pending = masks.get(input);
  if (!pending) {
    pending = subjectMask(input, status);
    masks.set(input, pending);
    // A failed attempt shouldn't stick to this input.
    pending.catch(() => masks.delete(input));
  }
  return pending;
}

/** The subject mask scaled up to width × height, in the alpha of a canvas. */
export function maskCanvas(
  mask: Float32Array,
  width: number,
  height: number,
): OffscreenCanvas {
  const [small, smallContext] = createCanvas(MASK_SIZE, MASK_SIZE);
  const image = smallContext.createImageData(MASK_SIZE, MASK_SIZE);
  for (let i = 0; i < mask.length; i++) {
    image.data[i * 4 + 3] = Math.round(mask[i] * 255);
  }
  smallContext.putImageData(image, 0, 0);
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(small, 0, 0, width, height);
  return canvas;
}
