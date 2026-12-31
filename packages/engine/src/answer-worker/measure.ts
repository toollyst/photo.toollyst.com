import { areaMeasure, areaParts } from '../core/graph/measure';
import type { AreaMeasured, MeasureRequest } from './questions';

/* Worker only: a selection's numbers (`questions.ts`). */

/** The picture's pixels at the selection's size. */
function pixelsOf(
  picture: ImageBitmap,
  { width, height }: Pick<MeasureRequest, 'width' | 'height'>,
): Uint8ClampedArray {
  const context = new OffscreenCanvas(width, height).getContext('2d', {
    willReadFrequently: true,
  });
  if (!context) throw new Error('No canvas to read the picture on.');
  // Each pixel as it is, none mixed with the one beside it.
  context.imageSmoothingEnabled = false;
  context.drawImage(picture, 0, 0, width, height);
  picture.close();
  return context.getImageData(0, 0, width, height).data;
}

export function measured(request: MeasureRequest): AreaMeasured {
  const { width, height, mask, picture, parts } = request;
  const alpha = new Uint8Array(width * height);
  for (let p = 0; p < alpha.length; p++) alpha[p] = mask[p * 4 + 3];
  const rgba = picture ? pixelsOf(picture, request) : undefined;
  return {
    whole: areaMeasure(alpha, width, height, rgba),
    parts: parts ? areaParts(alpha, width, height, { ...parts, rgba }) : [],
  };
}
