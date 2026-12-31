import {
  type SubjectGrid,
  seeSubject,
  wholePixelsIn,
} from '../../core/area/subject';
import { FULL_RECT } from '../../core/place/geometry';
import type { Rect } from '../../core/types';
import { BIREFNET_LITE, U2NETP } from '../../models/catalog';
import { createCanvas } from '../../render/canvas';
import { type Asker, answered } from '../../render/models/answering';
import { rememberedOf } from '../../render/models/model-answers';
import { imagenetPlanes } from '../../render/models/model-input';
import { pixelsHash, planesKept } from '../../render/models/model-pictures';
import { onnxSession } from '../../render/models/onnx';
import type { RenderContext } from '../define';

/*
 * Worker only. Finds the main subject with the cutout item's model, from the
 * device's model store: BiRefNet lite at 1024 px on WebGPU, else U²-Netp at
 * 320 px on the CPU (see the catalog). The runtime loads from a public CDN
 * the first time; the model is downloaded once and kept. Both were trained
 * on photos squeezed to their square, so they see the photo whole, but a
 * long one (a tall canvas) only in a view widened round it (`modelView`,
 * STRETCH), never squeezed into a strip; then again closer round the
 * subject when they saw it small, in tiles while their cells there are
 * still coarser than about a pixel (`seeSubject`).
 */

/** How each cutout model sees the photo: its input size, and what it gives back. */
const RUNS: Record<string, { size: number; output: 'logits' | 'scores' }> = {
  [BIREFNET_LITE.id]: { size: 1024, output: 'logits' },
  [U2NETP.id]: { size: 320, output: 'scores' },
};

/** The most the models' square stretches what they look at: as they were trained. */
const STRETCH = 2;

const MISSING_MODEL =
  'Couldn’t load the background remover. Check your connection and try again.';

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
    throw new Error(MISSING_MODEL);
  });
  const run = RUNS[model];
  if (!run) throw new Error('This background remover is not supported.');
  const { size } = run;
  status('Finding the subject…');
  const count = size * size;
  /** The scores' least and their range in each look (U²-Netp): a tile's are stretched as the look round it. */
  const scales = new WeakMap<SubjectGrid, { min: number; range: number }>();
  /** The model's look at `view` of the input (0–1 of it). */
  const look = async (view: Rect, like?: SubjectGrid): Promise<SubjectGrid> => {
    const pixels = imagenetPlanes(input, size, size, view);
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
    const grid = { size, data: mask };
    if (run.output === 'logits') {
      for (let i = 0; i < count; i++) mask[i] = 1 / (1 + Math.exp(-raw[i]));
      return grid;
    }
    let scale = like && scales.get(like);
    if (!scale) {
      let min = Number.POSITIVE_INFINITY;
      let max = Number.NEGATIVE_INFINITY;
      for (let i = 0; i < count; i++) {
        min = Math.min(min, raw[i]);
        max = Math.max(max, raw[i]);
      }
      scale = { min, range: max - min || 1 };
    }
    scales.set(grid, scale);
    for (let i = 0; i < count; i++) {
      mask[i] = Math.min(1, Math.max(0, (raw[i] - scale.min) / scale.range));
    }
    return grid;
  };
  const mask = await seeSubject(input, look, STRETCH);
  return { ...mask, data: mask.data as Float32Array };
}

/** The model runs once per input, whichever layer asks: a cutout or a mask. */
const masks = rememberedOf<SubjectMask>('cutout');

/** How a grid over a view of the picture is kept (the sky's too). */
export const MASKS = planesKept<SubjectMask>({
  to({ data, detail, ...grid }) {
    const planes: Record<string, Float32Array> = { data };
    if (!detail) return { about: grid, planes };
    const { data: fine, ...part } = detail;
    planes.fine = Float32Array.from(fine);
    return { about: { ...grid, detail: part }, planes };
  },
  from({ about, planes: { data, fine } }) {
    const { detail, ...grid } = about as SubjectMask;
    const { size, rows = size } = grid;
    const isFull = (
      plane: Float32Array | Uint8ClampedArray | undefined,
      cells: number,
    ): plane is Float32Array =>
      plane instanceof Float32Array && plane.length === cells;
    if (!isFull(data, size * rows)) throw new Error('not a mask');
    if (!detail) return { ...grid, data };
    if (!isFull(fine, detail.size * detail.rows)) {
      throw new Error('not a mask');
    }
    return { ...grid, data, detail: { ...detail, data: fine } };
  },
});

/** `subjectMask`, remembered for this input (or the picture it shows: `answerKey`), and kept with the photo of the step that asks. */
export function cachedSubjectMask(
  input: ImageBitmap,
  status: RenderContext['status'],
  asker?: Asker,
): Promise<SubjectMask> {
  const find = () => masks.of(input, '', () => subjectMask(input, status));
  if (!asker) return find();
  return answered(
    {
      kind: 'subject',
      item: 'cutout',
      on: input,
      hash: () => pixelsHash(input),
      missing: MISSING_MODEL,
    },
    asker,
    MASKS,
    find,
  );
}

/** The answer `cachedSubjectMask` keeps for this picture, if the model has looked at it. */
export const keptSubjectMask = (picture: object) => masks.get(picture);

/** Cells as the alpha of a `size` × `rows` canvas. */
function cellsCanvas(size: number, rows: number, data: ArrayLike<number>) {
  const [small, smallContext] = createCanvas(size, rows);
  const image = smallContext.createImageData(size, rows);
  for (let i = 0; i < size * rows; i++) {
    image.data[i * 4 + 3] = Math.round(data[i] * 255);
  }
  smallContext.putImageData(image, 0, 0);
  return small;
}

/**
 * The subject mask (or another grid over a view of the picture) scaled up
 * to width × height, in the alpha of a canvas; nothing past its view. Its
 * finer `detail` decides over the whole pixels inside its own part (a
 * part pixel at its edge keeps the grid's, which is the same there).
 */
export function maskCanvas(
  { size, rows = size, data, view = FULL_RECT, detail }: SubjectGrid,
  width: number,
  height: number,
): OffscreenCanvas {
  const small = cellsCanvas(size, rows, data);
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(
    small,
    view.x * width,
    view.y * height,
    view.width * width,
    view.height * height,
  );
  small.width = 0;
  if (!detail) return canvas;
  const { area } = detail;
  const part = wholePixelsIn(area, width, height);
  if (!part) return canvas;
  const { left, top, right, bottom } = part;
  const fine = cellsCanvas(detail.size, detail.rows, detail.data);
  // Those pixels in its cells.
  const across = detail.size / (area.width * width);
  const down = detail.rows / (area.height * height);
  context.clearRect(left, top, right - left, bottom - top);
  context.drawImage(
    fine,
    (left - area.x * width) * across,
    (top - area.y * height) * down,
    (right - left) * across,
    (bottom - top) * down,
    left,
    top,
    right - left,
    bottom - top,
  );
  fine.width = 0;
  return canvas;
}
