import type { Rect } from '../../core/types';
import { createCanvas } from '../canvas';

/*
 * Worker only. A picture as the vision models here take it: the part of it
 * the model looks at (its view, `core/model-view.ts`; all of it unless
 * said) drawn at the model's size, clear past the picture's edges, its
 * red, green and blue as planes one after another, standardised as
 * ImageNet's mean and spread (what they were trained on).
 */

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };

/** `view` of the picture (0–1 of it) drawn at `width` × `height`. */
export function viewCanvas(
  input: CanvasImageSource & { width: number; height: number },
  width: number,
  height: number,
  view: Rect = WHOLE,
  smoothing?: ImageSmoothingQuality,
): OffscreenCanvas {
  const [canvas, context] = createCanvas(width, height);
  if (smoothing) context.imageSmoothingQuality = smoothing;
  context.drawImage(
    input,
    (-view.x / view.width) * width,
    (-view.y / view.height) * height,
    width / view.width,
    height / view.height,
  );
  return canvas;
}

/** The picture (or `view` of it) at `width` × `height`, as standardised RGB planes. */
export function imagenetPlanes(
  input: CanvasImageSource & { width: number; height: number },
  width: number,
  height: number,
  view: Rect = WHOLE,
  smoothing?: ImageSmoothingQuality,
): Float32Array {
  const context = viewCanvas(input, width, height, view, smoothing).getContext(
    '2d',
  );
  if (!context) throw new Error('Canvas is not available.');
  const { data } = context.getImageData(0, 0, width, height);
  const count = width * height;
  const planes = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) {
      planes[c * count + i] = (data[i * 4 + c] / 255 - MEAN[c]) / STD[c];
    }
  }
  return planes;
}
