import { createCanvas } from '../../render/canvas';
import { onnxSession } from '../../render/models/onnx';
import type { Pixels } from '../../retouch/pixels';
import type { RenderContext } from '../define';

/*
 * Worker only. Fills a hole with the erase item's model (Big LaMa, see the
 * catalog): the picture around the hole, scaled to the model's 512 px, and
 * what it draws scaled back. The model sees the same share of the picture
 * at every size, so the preview and the full-size file get the same fill.
 * The 8-bit engine scales on canvases (`modelFill`); the GPU engine scales
 * in floats and runs the same model (`removeModel`).
 */

/** The model's fixed input size. */
export const REMOVE_SIZE = 512;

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
    throw new Error(
      'Couldn’t load the remove model. Check your connection and try again.',
    );
  });
  status('Removing…');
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

/** `picture` with the hole (1 = fill) drawn in by the model; the same size. */
export async function modelFill(
  picture: Pixels,
  hole: Uint8Array,
  status: RenderContext['status'],
): Promise<Pixels> {
  const SIZE = REMOVE_SIZE;
  const { width, height } = picture;
  const [full, fullContext] = createCanvas(width, height);
  fullContext.putImageData(
    new ImageData(new Uint8ClampedArray(picture.data), width, height),
    0,
    0,
  );
  const [small, smallContext] = createCanvas(SIZE, SIZE);
  smallContext.imageSmoothingQuality = 'high';
  smallContext.drawImage(full, 0, 0, SIZE, SIZE);
  const seenBytes = smallContext.getImageData(0, 0, SIZE, SIZE).data;

  // The hole at 512, grown to every pixel it touches, so none of what is
  // removed bleeds back in from the edge.
  const [holes, holesContext] = createCanvas(width, height);
  const holeImage = holesContext.createImageData(width, height);
  for (let i = 0; i < hole.length; i++)
    holeImage.data[i * 4 + 3] = hole[i] * 255;
  holesContext.putImageData(holeImage, 0, 0);
  smallContext.clearRect(0, 0, SIZE, SIZE);
  smallContext.drawImage(holes, 0, 0, SIZE, SIZE);
  const holeSeen = smallContext.getImageData(0, 0, SIZE, SIZE).data;

  const count = SIZE * SIZE;
  const seen = new Float32Array(3 * count);
  const inside = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    inside[i] = holeSeen[i * 4 + 3] > 0 ? 1 : 0;
    for (let c = 0; c < 3; c++) seen[i * 3 + c] = seenBytes[i * 4 + c] / 255;
  }
  const drawn = await removeModel(seen, inside, status);
  const filled = smallContext.createImageData(SIZE, SIZE);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) filled.data[i * 4 + c] = drawn[i * 3 + c];
    filled.data[i * 4 + 3] = 255;
  }
  smallContext.putImageData(filled, 0, 0);
  fullContext.imageSmoothingQuality = 'high';
  fullContext.drawImage(small, 0, 0, width, height);
  const back = fullContext.getImageData(0, 0, width, height);
  full.width = 0;
  holes.width = 0;
  return { width, height, data: back.data };
}
