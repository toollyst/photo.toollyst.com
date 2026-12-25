import type { Rect, Stroke } from '../core/types';
import type { RenderContext } from '../layers/define';
import { SAM21_TINY } from '../models/catalog';
import {
  bestMask,
  inView,
  maskInBox,
  type ObjectAnswers,
  objectAnswers,
  objectView,
  pointInView,
  pointView,
  strokePoints,
} from '../selection/objects';
import { answerKey } from './model-answers';
import { imagenetPlanes } from './model-input';
import { onnxSession } from './onnx';

/*
 * Worker only. Select Objects: SAM 2.1 (the objects item's model, from the
 * device's model store). Its image encoder looks at a 1024 × 1024 square of
 * the picture round the box asked about (`objectView`: the picture in its
 * own shape, never squeezed), once for each square (a preview and the full
 * size alike); its decoder then answers the box, with points along the
 * strokes brushed over the thing, in tens of milliseconds; or one point
 * alone, on the whole picture, with all three of its answers kept. All of
 * it is remembered for the picture.
 */

/** The encoder's input, square: the view of the picture drawn to it. */
const SIDE = 1024;
/** The model's graphs, by their file in the catalog entry. */
const ENCODER = 0;
const DECODER = 2;

/** What the encoder found, by output name. */
type Embeddings = Record<
  string,
  { data: Float32Array; dims: readonly number[] }
>;

/**
 * The likelihood of the thing on a `width` × `height` grid over `view`,
 * the square of the picture the model looked at (0–1 of the picture,
 * `objectView`; it may reach past its edges).
 */
export type ObjectMask = {
  width: number;
  height: number;
  data: Float32Array;
  view: Rect;
};

const failed = () => {
  throw new Error(
    'Couldn’t load the object model. Check your connection and try again.',
  );
};

async function embeddingsOf(
  input: ImageBitmap,
  view: Rect,
  status: RenderContext['status'],
): Promise<Embeddings> {
  const { ort, session, model } = await onnxSession(
    'objects',
    status,
    'Loading the object model…',
    ENCODER,
  ).catch(failed);
  if (model !== SAM21_TINY.id) {
    throw new Error('This object model is not supported.');
  }
  status('Looking at the photo…');
  return session.run({
    [session.inputNames[0]]: new ort.Tensor(
      'float32',
      imagenetPlanes(input, SIDE, SIDE, view, 'high'),
      [1, 3, SIDE, SIDE],
    ),
  });
}

const looked = new WeakMap<object, Map<string, Promise<Embeddings>>>();
const found = new WeakMap<object, Map<string, Promise<ObjectMask>>>();

/** What is known of `input` by `key`, worked out the first time; not kept when that fails. */
function remembered<T>(
  known: WeakMap<object, Map<string, Promise<T>>>,
  input: ImageBitmap,
  key: string,
  work: () => Promise<T>,
): Promise<T> {
  const of = answerKey(input);
  const all = known.get(of) ?? new Map<string, Promise<T>>();
  known.set(of, all);
  let pending = all.get(key);
  if (!pending) {
    pending = work();
    all.set(key, pending);
    pending.catch(() => all.delete(key));
  }
  return pending;
}

const cachedEmbeddings = (
  input: ImageBitmap,
  view: Rect,
  status: RenderContext['status'],
): Promise<Embeddings> =>
  remembered(looked, input, JSON.stringify(view), () =>
    embeddingsOf(input, view, status),
  );

/**
 * Asks the decoder about a view of the picture: points and a box in its
 * units (0–1). Its masks (three, one after another) and their scores.
 */
async function decoded(
  input: ImageBitmap,
  view: Rect,
  points: { x: number; y: number }[],
  box: Rect | null,
  status: RenderContext['status'],
) {
  const embeddings = await cachedEmbeddings(input, view, status);
  const { ort, session } = await onnxSession(
    'objects',
    status,
    'Loading the object model…',
    DECODER,
  ).catch(failed);
  status('Finding the object…');
  const feeds: Record<string, unknown> = {
    input_points: new ort.Tensor(
      'float32',
      Float32Array.from(points.flatMap(({ x, y }) => [x * SIDE, y * SIDE])),
      [1, 1, points.length, 2],
    ),
    input_labels: new ort.Tensor(
      'int64',
      BigInt64Array.from(points.map(() => 1n)),
      [1, 1, points.length],
    ),
    // Without one, none: a graph wants the input all the same.
    input_boxes: new ort.Tensor(
      'float32',
      Float32Array.from(
        box
          ? [
              box.x * SIDE,
              box.y * SIDE,
              (box.x + box.width) * SIDE,
              (box.y + box.height) * SIDE,
            ]
          : [],
      ),
      [1, box ? 1 : 0, 4],
    ),
  };
  for (const name of session.inputNames) {
    if (name in embeddings) {
      const { data, dims } = embeddings[name];
      feeds[name] = new ort.Tensor('float32', data, [...dims]);
    }
  }
  const outputs = await session.run(feeds);
  const masks = outputs.pred_masks;
  return {
    scores: outputs.iou_scores.data,
    logits: masks.data,
    height: masks.dims[masks.dims.length - 2],
    width: masks.dims[masks.dims.length - 1],
  };
}

async function objectMask(
  input: ImageBitmap,
  rect: Rect,
  strokes: readonly Stroke[] | undefined,
  status: RenderContext['status'],
): Promise<ObjectMask> {
  const view = objectView(rect, input);
  // The box and the points as the model saw them: in its view's units.
  const points = strokePoints(strokes).map((point) => pointInView(point, view));
  const box = inView(rect, view);
  const { scores, logits, width, height } = await decoded(
    input,
    view,
    points,
    box,
    status,
  );
  const best = bestMask(scores);
  return {
    width,
    height,
    data: maskInBox(
      logits.subarray(best * width * height, (best + 1) * width * height),
      width,
      height,
      box,
    ),
    view,
  };
}

/** Looks at the whole picture, once: the slow part of what is at any point of it. */
export async function lookedAtForThings(
  input: ImageBitmap,
  status: RenderContext['status'],
) {
  await cachedEmbeddings(input, pointView(input), status);
}

/** The model's square is told where to look to this part of its pixels: a point put back by a crop is the same one. */
const PARTS = 16;

/** What the model says is at a point (0–1) of the picture. */
async function objectAt(
  input: ImageBitmap,
  at: { x: number; y: number },
  status: RenderContext['status'],
): Promise<ObjectAnswers> {
  const view = pointView(input);
  const { x, y } = pointInView(at, view);
  const near = (value: number) =>
    Math.round(value * SIDE * PARTS) / PARTS / SIDE;
  const { scores, logits, width, height } = await decoded(
    input,
    view,
    [{ x: near(x), y: near(y) }],
    null,
    status,
  );
  return objectAnswers(logits, scores, width, height, view);
}

const atPoints = new WeakMap<object, Map<string, Promise<ObjectAnswers>>>();
/** The last point only passed, by picture. */
const passed = new WeakMap<
  object,
  { key: string; answers: Promise<ObjectAnswers> }
>();

const pointKey = (at: { x: number; y: number }) => JSON.stringify([at.x, at.y]);

/** What is at a point, remembered for this input: what a selection is of. */
export const cachedObjectAt = (
  input: ImageBitmap,
  at: { x: number; y: number },
  status: RenderContext['status'],
): Promise<ObjectAnswers> =>
  remembered(atPoints, input, pointKey(at), () => {
    // Pressed where it was passed: what was shown there is what is selected.
    const last = passed.get(answerKey(input));
    return last?.key === pointKey(at)
      ? last.answers
      : objectAt(input, at, status);
  });

/** What is at a point only passed, on the way to a press: the last one alone is kept. */
export function passedObjectAt(
  input: ImageBitmap,
  at: { x: number; y: number },
  status: RenderContext['status'],
): Promise<ObjectAnswers> {
  const of = answerKey(input);
  const key = pointKey(at);
  const known = atPoints.get(of)?.get(key);
  if (known) return known;
  const last = passed.get(of);
  if (last?.key === key) return last.answers;
  const answers = objectAt(input, at, status);
  passed.set(of, { key, answers });
  answers.catch(() => {
    if (passed.get(of)?.answers === answers) passed.delete(of);
  });
  return answers;
}

/** The thing in `rect` (and under `strokes`), remembered for this input and ask. */
export const cachedObjectMask = (
  input: ImageBitmap,
  rect: Rect,
  strokes: readonly Stroke[] | undefined,
  status: RenderContext['status'],
): Promise<ObjectMask> =>
  remembered(found, input, JSON.stringify([rect, strokes ?? []]), () =>
    objectMask(input, rect, strokes, status),
  );
