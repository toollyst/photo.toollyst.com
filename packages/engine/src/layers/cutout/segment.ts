import { closerLook, lookAgainAt, subjectBox } from '../../core/subject';
import { BIREFNET_LITE, U2NETP } from '../../models/catalog';
import { createCanvas } from '../../render/canvas';
import { imagenetPlanes } from '../../render/model-input';
import { onnxSession } from '../../render/onnx';
import type { RenderContext } from '../define';

/*
 * Worker only. Finds the main subject with the cutout item's model, from the
 * device's model store: BiRefNet lite at 1024 px on WebGPU, else U²-Netp at
 * 320 px on the CPU (see the catalog). The runtime loads from a public CDN
 * the first time; the model is downloaded once and kept.
 */

/** How each cutout model sees the photo: its input size, and what it gives back. */
const RUNS: Record<string, { size: number; output: 'logits' | 'scores' }> = {
  [BIREFNET_LITE.id]: { size: 1024, output: 'logits' },
  [U2NETP.id]: { size: 320, output: 'scores' },
};

/** How likely each pixel belongs to the subject, 0–1, on a `size` × `size` grid. */
export type SubjectMask = { size: number; data: Float32Array };

/** How likely each pixel belongs to the subject. */
async function subjectMask(
  input: ImageBitmap,
  status: RenderContext['status'],
): Promise<SubjectMask> {
  const { ort, session, model } = await onnxSession(
    'cutout',
    status,
    'Loading the background remover…',
  ).catch(() => {
    throw new Error(
      'Couldn’t load the background remover. Check your connection and try again.',
    );
  });
  const run = RUNS[model];
  if (!run) throw new Error('This background remover is not supported.');
  const { size } = run;
  status('Finding the subject…');
  const count = size * size;
  const look = async (source: CanvasImageSource): Promise<SubjectMask> => {
    const pixels = imagenetPlanes(source, size, size);
    const outputs = await session.run({
      [session.inputNames[0]]: new ort.Tensor('float32', pixels, [
        1,
        3,
        size,
        size,
      ]),
    });
    const raw = outputs[session.outputNames[0]].data;
    const mask = new Float32Array(count);
    if (run.output === 'logits') {
      for (let i = 0; i < count; i++) mask[i] = 1 / (1 + Math.exp(-raw[i]));
    } else {
      let min = Number.POSITIVE_INFINITY;
      let max = Number.NEGATIVE_INFINITY;
      for (let i = 0; i < count; i++) {
        min = Math.min(min, raw[i]);
        max = Math.max(max, raw[i]);
      }
      const range = max - min || 1;
      for (let i = 0; i < count; i++) mask[i] = (raw[i] - min) / range;
    }
    return { size, data: mask };
  };
  const first = await look(input);
  // A small subject was seen in few cells: show the model it again, closer.
  const box = subjectBox(first);
  const crop = box && lookAgainAt(box);
  if (!crop) return first;
  const width = Math.max(1, Math.round(crop.width * input.width));
  const height = Math.max(1, Math.round(crop.height * input.height));
  const [part, context] = createCanvas(width, height);
  context.drawImage(
    input,
    crop.x * input.width,
    crop.y * input.height,
    crop.width * input.width,
    crop.height * input.height,
    0,
    0,
    width,
    height,
  );
  const close = await look(part);
  const both = closerLook(first, close, crop);
  return { size: both.size, data: both.data as Float32Array };
}

/** The model runs once per input, whichever layer asks: a cutout or a mask. */
const masks = new WeakMap<ImageBitmap, Promise<SubjectMask>>();

/** `subjectMask`, remembered for this input. */
export function cachedSubjectMask(
  input: ImageBitmap,
  status: RenderContext['status'],
): Promise<SubjectMask> {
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
  { size, data }: SubjectMask,
  width: number,
  height: number,
): OffscreenCanvas {
  const [small, smallContext] = createCanvas(size, size);
  const image = smallContext.createImageData(size, size);
  for (let i = 0; i < data.length; i++) {
    image.data[i * 4 + 3] = Math.round(data[i] * 255);
  }
  smallContext.putImageData(image, 0, 0);
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(small, 0, 0, width, height);
  return canvas;
}
