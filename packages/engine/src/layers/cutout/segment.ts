import { FULL_RECT } from '../../core/geometry';
import { modelView } from '../../core/model-view';
import {
  closerLook,
  lookAgainAt,
  type SubjectGrid,
  subjectBox,
} from '../../core/subject';
import type { Rect } from '../../core/types';
import { BIREFNET_LITE, U2NETP } from '../../models/catalog';
import { createCanvas } from '../../render/canvas';
import { imagenetPlanes, viewCanvas } from '../../render/model-input';
import { onnxSession } from '../../render/onnx';
import type { RenderContext } from '../define';

/*
 * Worker only. Finds the main subject with the cutout item's model, from the
 * device's model store: BiRefNet lite at 1024 px on WebGPU, else U²-Netp at
 * 320 px on the CPU (see the catalog). The runtime loads from a public CDN
 * the first time; the model is downloaded once and kept. Both were trained
 * on photos squeezed to their square, so they see the photo whole, but a
 * long one (a tall canvas) only in a view widened round it (`modelView`,
 * STRETCH), never squeezed into a strip; then again closer round the
 * subject when they saw it small.
 */

/** How each cutout model sees the photo: its input size, and what it gives back. */
const RUNS: Record<string, { size: number; output: 'logits' | 'scores' }> = {
  [BIREFNET_LITE.id]: { size: 1024, output: 'logits' },
  [U2NETP.id]: { size: 320, output: 'scores' },
};

/** The most the models' square stretches what they look at: as they were trained. */
const STRETCH = 2;

/**
 * How likely each pixel belongs to the subject, 0–1, on a grid (`size`
 * across, `rows` down) over the part of the picture the model looked at (`view`).
 */
export type SubjectMask = SubjectGrid & { data: Float32Array; view: Rect };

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
  /** The model's look at `view` of `source` (0–1 of it). */
  const look = async (
    source: CanvasImageSource & { width: number; height: number },
    view: Rect,
  ): Promise<SubjectGrid & { data: Float32Array }> => {
    const pixels = imagenetPlanes(source, size, size, view);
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
  const view = modelView(FULL_RECT, input, { stretch: STRETCH });
  const first = { ...(await look(input, view)), view };
  // A small subject was seen in few cells: show the model it again, closer.
  const box = subjectBox(first);
  const crop = box && lookAgainAt(box, first.view);
  if (!crop) return first;
  // The part of the photo round it, at its own pixels first.
  const closeView = modelView(crop, input, { stretch: STRETCH });
  const part = viewCanvas(
    input,
    Math.max(1, Math.round(closeView.width * input.width)),
    Math.max(1, Math.round(closeView.height * input.height)),
    closeView,
  );
  const close = await look(part, FULL_RECT);
  part.width = 0;
  const both = closerLook(first, close, closeView, input);
  return {
    ...both,
    data: both.data as Float32Array,
    view: both.view ?? first.view,
  };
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

/**
 * The subject mask (or another grid over a view of the picture) scaled up
 * to width × height, in the alpha of a canvas; nothing past its view.
 */
export function maskCanvas(
  {
    size,
    rows = size,
    data,
    view = FULL_RECT,
  }: SubjectGrid & { data: Float32Array },
  width: number,
  height: number,
): OffscreenCanvas {
  const [small, smallContext] = createCanvas(size, rows);
  const image = smallContext.createImageData(size, rows);
  for (let i = 0; i < data.length; i++) {
    image.data[i * 4 + 3] = Math.round(data[i] * 255);
  }
  smallContext.putImageData(image, 0, 0);
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(
    small,
    view.x * width,
    view.y * height,
    view.width * width,
    view.height * height,
  );
  return canvas;
}
