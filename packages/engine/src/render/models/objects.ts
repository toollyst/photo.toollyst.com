import type { Rect, Stroke } from '../../core/types';
import type { RenderContext } from '../../layers/define';
import { SAM21_TINY } from '../../models/catalog';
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
} from '../../selection/objects';
import { type Asker, answered, digestOf, type Question } from './answering';
import { answerKey, rememberedOf } from './model-answers';
import { imagenetPlanes } from './model-input';
import { pixelsHash, planesKept } from './model-pictures';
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

const MISSING_MODEL =
  'Couldn’t load the object model. Check your connection and try again.';

type Point = { x: number; y: number };

/** What the encoder found, by output name. */
type Embeddings = Record<
  string,
  { data: Float32Array; dims: readonly number[] }
>;

/**
 * How much of each cell is the thing, on a `width` × `height` grid over `view`,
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
  throw new Error(MISSING_MODEL);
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

/** What it saw is 17 MB a view: the few looked at last, one of them the whole picture's that a pointer goes over. */
const LOOKS_KEPT = 4;
const looked = rememberedOf<Embeddings>('objects', LOOKS_KEPT);
const found = rememberedOf<ObjectMask>('objects');

const cachedEmbeddings = (
  input: ImageBitmap,
  view: Rect,
  status: RenderContext['status'],
): Promise<Embeddings> =>
  looked.of(input, JSON.stringify(view), () =>
    embeddingsOf(input, view, status),
  );

/**
 * Asks the decoder about a view of the picture: points and a box in its
 * units (0–1). Its masks (three, one after another) and their scores.
 */
async function decoded(
  input: ImageBitmap,
  view: Rect,
  points: Point[],
  box: Rect | null,
  status: RenderContext['status'],
  /** Points the thing is not at. */
  not: Point[] = [],
) {
  const embeddings = await cachedEmbeddings(input, view, status);
  const { ort, session } = await onnxSession(
    'objects',
    status,
    'Loading the object model…',
    DECODER,
  ).catch(failed);
  status('Finding the object…');
  const all = [...points, ...not];
  const feeds: Record<string, unknown> = {
    input_points: new ort.Tensor(
      'float32',
      Float32Array.from(all.flatMap(({ x, y }) => [x * SIDE, y * SIDE])),
      [1, 1, all.length, 2],
    ),
    input_labels: new ort.Tensor(
      'int64',
      BigInt64Array.from(all, (_, i) => (i < points.length ? 1n : 0n)),
      [1, 1, all.length],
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
  view = objectView(rect, input),
): Promise<ObjectMask> {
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

/** What the model says is at points (0–1) of the picture, and not at others. */
async function objectAt(
  input: ImageBitmap,
  { is, not }: { is: Point[]; not: Point[] },
  status: RenderContext['status'],
): Promise<ObjectAnswers> {
  const view = pointView(input);
  const near = (value: number) =>
    Math.round(value * SIDE * PARTS) / PARTS / SIDE;
  const seen = (at: Point) => {
    const { x, y } = pointInView(at, view);
    return { x: near(x), y: near(y) };
  };
  const { scores, logits, width, height } = await decoded(
    input,
    view,
    is.map(seen),
    null,
    status,
    not.map(seen),
  );
  return objectAnswers(logits, scores, width, height, view);
}

const atPoints = rememberedOf<ObjectAnswers>('objects');
/** The last point only passed, by picture. */
const passed = new WeakMap<
  object,
  { key: string; answers: Promise<ObjectAnswers> }
>();

const pointKey = (at: { x: number; y: number }) => JSON.stringify([at.x, at.y]);

/** What is asked about, besides the picture. */
async function questionOf(
  kind: string,
  input: ImageBitmap,
  asked: unknown,
): Promise<Question> {
  const ask = await digestOf(asked);
  return {
    kind,
    item: 'objects',
    ask,
    named: ask,
    on: input,
    hash: () => pixelsHash(input),
    missing: MISSING_MODEL,
  };
}

/** How what is at a point is kept. */
const THINGS = planesKept<ObjectAnswers>({
  to: ({ masks, ...about }) => ({
    about,
    planes: Object.fromEntries(masks.map((mask, i) => [i, mask])),
  }),
  from({ about, planes }) {
    const answers = about as Omit<ObjectAnswers, 'masks'>;
    const { width, height, boxes, view } = answers;
    const masks = boxes.flatMap((_, i) => {
      const mask = planes[i];
      return mask instanceof Uint8ClampedArray && mask.length === width * height
        ? [mask]
        : [];
    });
    if (!view || !masks.length || masks.length !== boxes.length) {
      throw new Error('not of a thing');
    }
    return { ...answers, masks };
  },
});

/** What is at a point, remembered for this input, and kept with the photo of the step that asks: what a selection is of. */
export async function cachedObjectAt(
  input: ImageBitmap,
  at: { x: number; y: number },
  status: RenderContext['status'],
  asker?: Asker,
): Promise<ObjectAnswers> {
  const find = () =>
    atPoints.of(input, pointKey(at), () => {
      // Pressed where it was passed: what was shown there is what is selected.
      const last = passed.get(answerKey(input));
      return last?.key === pointKey(at)
        ? last.answers
        : objectAt(input, { is: [at], not: [] }, status);
    });
  if (!asker) return find();
  const question = await questionOf('thing', input, [at.x, at.y]);
  return answered(question, asker, THINGS, find);
}

/** What is under a stroke brushed over a thing (`strokeAsk`), remembered and kept as what is at a point is. */
export async function cachedObjectUnder(
  input: ImageBitmap,
  ask: { is: Point[]; not: Point[] },
  status: RenderContext['status'],
  asker?: Asker,
): Promise<ObjectAnswers> {
  const asked = [ask.is, ask.not].map((points) =>
    points.map(({ x, y }) => [x, y]),
  );
  const find = () =>
    atPoints.of(input, JSON.stringify(asked), () =>
      objectAt(input, ask, status),
    );
  if (!asker) return find();
  const question = await questionOf('thing', input, asked);
  return answered(question, asker, THINGS, find);
}

/** What is at a point only passed, on the way to a press: the last one alone is kept. */
export function passedObjectAt(
  input: ImageBitmap,
  at: { x: number; y: number },
  status: RenderContext['status'],
): Promise<ObjectAnswers> {
  const of = answerKey(input);
  const key = pointKey(at);
  const known = atPoints.get(input, key);
  if (known) return known;
  const last = passed.get(of);
  if (last?.key === key) return last.answers;
  const answers = objectAt(input, { is: [at], not: [] }, status);
  passed.set(of, { key, answers });
  answers.catch(() => {
    if (passed.get(of)?.answers === answers) passed.delete(of);
  });
  return answers;
}

/** How the thing in a box is kept. */
const OBJECTS = planesKept<ObjectMask>({
  to: ({ data, ...about }) => ({ about, planes: { data } }),
  from({ about, planes: { data } }) {
    const { width, height, view } = about as ObjectMask;
    const isIt = data instanceof Float32Array && data.length === width * height;
    if (!isIt || !view) throw new Error('not of a thing');
    return { width, height, view, data };
  },
});

/** The thing in `rect` (and under `strokes`), remembered for this input and ask, and kept with the photo of the step that asks. */
export async function cachedObjectMask(
  input: ImageBitmap,
  rect: Rect,
  strokes: readonly Stroke[] | undefined,
  status: RenderContext['status'],
  asker?: Asker,
  /** Where it looks for it, with others there (`objectViews`), instead of round it alone. */
  view?: Rect,
): Promise<ObjectMask> {
  const asked = [rect, strokes ?? [], ...(view ? [view] : [])];
  const find = () =>
    found.of(input, JSON.stringify(asked), () =>
      objectMask(input, rect, strokes, status, view),
    );
  if (!asker) return find();
  const question = await questionOf('object', input, asked);
  return answered(question, asker, OBJECTS, find);
}
