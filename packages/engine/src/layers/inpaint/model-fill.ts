import type { Size } from '../../core/types';
import { type Asker, answered } from '../../render/answering';
import { createCanvas } from '../../render/canvas';
import { hex, pictureKept } from '../../render/model-pictures';
import { onnxSession } from '../../render/onnx';
import type { Pixels } from '../../retouch/pixels';
import type { RenderContext } from '../define';

/*
 * Worker only. Fills a hole with the erase item's model (Big LaMa, see the
 * catalog): the picture around the hole, scaled to the model's 512 px, and
 * what it draws scaled back. The model sees the same share of the picture
 * at every size, so the preview and the full-size file get the same fill
 * (but of a long thin thing, whole at first and then in pieces).
 * The 8-bit engine scales on canvases (`modelFill`); the GPU engine scales
 * in floats and runs the same model (`removeModel`).
 */

/** The model's fixed input size. */
export const REMOVE_SIZE = 512;

/** What it says while the model draws. */
export const REMOVING = 'Removing…';

const MISSING_MODEL =
  'Couldn’t load the remove model. Check your connection and try again.';

/**
 * The remove model on a `REMOVE_SIZE` square: `seen` (RGB, 0–1, row by row,
 * three a pixel) with `hole` (1 = fill, a value a cell), what it draws as
 * levels (0–255, RGB, three a pixel). The hole is cleared before the model
 * sees it.
 */
export async function removeModel(
  seen: ArrayLike<number>,
  hole: ArrayLike<number>,
  status: RenderContext['status'],
): Promise<Float32Array> {
  const { ort, session } = await onnxSession(
    'erase',
    status,
    'Loading the remove model…',
  ).catch(() => {
    throw new Error(MISSING_MODEL);
  });
  status(REMOVING);
  const count = REMOVE_SIZE * REMOVE_SIZE;
  const image = new Float32Array(3 * count);
  const mask = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const inside = hole[i] > 0 ? 1 : 0;
    mask[i] = inside;
    for (let c = 0; c < 3; c++) {
      image[c * count + i] = inside ? 0 : seen[i * 3 + c];
    }
  }
  const feeds: Record<string, unknown> = {};
  for (const name of session.inputNames) {
    feeds[name] = /mask/i.test(name)
      ? new ort.Tensor('float32', mask, [1, 1, REMOVE_SIZE, REMOVE_SIZE])
      : new ort.Tensor('float32', image, [1, 3, REMOVE_SIZE, REMOVE_SIZE]);
  }
  const outputs = await session.run(feeds);
  const drawn = outputs[session.outputNames[0]].data as ArrayLike<number>;
  // Some exports give 0–1, this one 0–255.
  let most = 0;
  for (let i = 0; i < drawn.length; i++) most = Math.max(most, drawn[i]);
  const scale = most <= 1.5 ? 255 : 1;
  const levels = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++)
      levels[i * 3 + c] = drawn[c * count + i] * scale;
  }
  return levels;
}

const COUNT = REMOVE_SIZE * REMOVE_SIZE;

/** What the model is given: the picture (RGBA) with the hole in it clear, 512 px square. */
type Given = Uint8ClampedArray<ArrayBuffer>;

/** `picture` (a canvas) and its hole (1 = fill) as the model is given them. */
function givenOf(picture: OffscreenCanvas, hole: Uint8Array): Given {
  const SIZE = REMOVE_SIZE;
  const { width, height } = picture;
  const [, small] = createCanvas(SIZE, SIZE);
  small.imageSmoothingQuality = 'high';
  small.drawImage(picture, 0, 0, SIZE, SIZE);
  const given = small.getImageData(0, 0, SIZE, SIZE).data;

  // The hole at 512, grown to every pixel it touches, so none of what is
  // removed bleeds back in from the edge.
  const [holes, holesContext] = createCanvas(width, height);
  const holeImage = holesContext.createImageData(width, height);
  for (let i = 0; i < hole.length; i++)
    holeImage.data[i * 4 + 3] = hole[i] * 255;
  holesContext.putImageData(holeImage, 0, 0);
  small.clearRect(0, 0, SIZE, SIZE);
  small.drawImage(holes, 0, 0, SIZE, SIZE);
  const inside = small.getImageData(0, 0, SIZE, SIZE).data;
  holes.width = 0;
  for (let i = 0; i < given.length; i += 4) {
    if (inside[i + 3] > 0) given.fill(0, i, i + 4);
    else given[i + 3] = 255;
  }
  return given;
}

/** What the model draws for that, RGB bytes. */
async function drawnFor(
  given: Given,
  status: RenderContext['status'],
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const seen = new Float32Array(3 * COUNT);
  const inside = new Uint8Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    inside[i] = given[i * 4 + 3] ? 0 : 1;
    for (let c = 0; c < 3; c++) seen[i * 3 + c] = given[i * 4 + c] / 255;
  }
  return Uint8ClampedArray.from(await removeModel(seen, inside, status));
}

const KEPT = pictureKept({ width: REMOVE_SIZE, height: REMOVE_SIZE });

/**
 * `picture` with the hole (1 = fill) drawn in by the model; the same size.
 * What the model draws is kept by what it is given: the rest of the photo
 * may change. `ask` says which hole it is in the document's words, on a
 * photo (or its copy) `on` big.
 */
export async function modelFill(
  picture: Pixels,
  hole: Uint8Array,
  status: RenderContext['status'],
  {
    ask,
    on,
    asker,
    runs,
  }: {
    ask: string;
    on: Size;
    asker: Asker | undefined;
    /** The model is about to draw: no answer kept is this one's. */
    runs?: () => void;
  },
): Promise<Pixels> {
  const SIZE = REMOVE_SIZE;
  const { width, height } = picture;
  const [full, fullContext] = createCanvas(width, height);
  fullContext.putImageData(
    new ImageData(new Uint8ClampedArray(picture.data), width, height),
    0,
    0,
  );
  let given: Given | null = null;
  const giving = () => {
    given ??= givenOf(full, hole);
    return given;
  };
  const drawn = await answered(
    {
      kind: 'erase',
      item: 'erase',
      ask,
      on,
      hash: async () => {
        const digest = await crypto.subtle.digest('SHA-256', giving());
        return `${SIZE}x${SIZE}-${hex(digest)}`;
      },
      missing: MISSING_MODEL,
    },
    asker,
    KEPT,
    () => {
      runs?.();
      return drawnFor(giving(), status);
    },
  );
  const [small, smallContext] = createCanvas(SIZE, SIZE);
  const filled = smallContext.createImageData(SIZE, SIZE);
  for (let i = 0; i < COUNT; i++) {
    for (let c = 0; c < 3; c++) filled.data[i * 4 + c] = drawn[i * 3 + c];
    filled.data[i * 4 + 3] = 255;
  }
  smallContext.putImageData(filled, 0, 0);
  fullContext.imageSmoothingQuality = 'high';
  fullContext.drawImage(small, 0, 0, width, height);
  const back = fullContext.getImageData(0, 0, width, height);
  full.width = 0;
  return { width, height, data: back.data };
}
