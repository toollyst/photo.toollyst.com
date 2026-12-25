import { type Gray, leanOf, uprightLines } from '../filters/straight-lines';
import type { LineWorkerMessage, LineWorkerRequest } from './protocol';

/*
 * The line worker: one picture's straight lines, on a thread of its own,
 * which the window ends once it answered (`render/lines.ts`).
 */

const scope = self as unknown as {
  postMessage(message: LineWorkerMessage): void;
  onmessage: ((event: MessageEvent<LineWorkerRequest>) => void) | null;
};

/** A picture in gray; where it is clear, on black. */
function grayOf(picture: ImageBitmap): Gray {
  const { width, height } = picture;
  const context = new OffscreenCanvas(width, height).getContext('2d', {
    willReadFrequently: true,
  });
  if (!context) throw new Error('No canvas to read the picture on.');
  context.drawImage(picture, 0, 0);
  picture.close();
  const { data } = context.getImageData(0, 0, width, height);
  const gray = new Float32Array(width * height);
  for (let p = 0; p < gray.length; p++) {
    const i = p * 4;
    gray[p] =
      ((0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) *
        data[i + 3]) /
      255;
  }
  return { width, height, data: gray };
}

scope.onmessage = ({ data: { picture, want } }) => {
  try {
    const gray = grayOf(picture);
    scope.postMessage({
      found: want === 'lean' ? leanOf(gray) : uprightLines(gray),
    });
  } catch (error) {
    scope.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
