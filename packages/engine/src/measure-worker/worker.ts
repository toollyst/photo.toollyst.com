import { areaMeasure, areaParts } from '../core/measure';
import type { MeasureMessage, MeasureRequest } from './protocol';

/*
 * The measure worker: one selection's numbers, on a thread of its own, which
 * the window ends once it answered (`render/measuring.ts`).
 */

const scope = self as unknown as {
  postMessage(message: MeasureMessage): void;
  onmessage: ((event: MessageEvent<MeasureRequest>) => void) | null;
};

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

scope.onmessage = ({ data }) => {
  try {
    const { width, height, mask, picture, parts } = data;
    const alpha = new Uint8Array(width * height);
    for (let p = 0; p < alpha.length; p++) alpha[p] = mask[p * 4 + 3];
    const rgba = picture ? pixelsOf(picture, data) : undefined;
    scope.postMessage({
      measured: {
        whole: areaMeasure(alpha, width, height, rgba),
        parts: parts ? areaParts(alpha, width, height, { ...parts, rgba }) : [],
      },
    });
  } catch (error) {
    scope.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
