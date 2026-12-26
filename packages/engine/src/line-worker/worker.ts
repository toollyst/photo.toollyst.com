import { gather } from '../filters/gather';
import { type Gray, leanOf, uprightLines } from '../filters/straight-lines';
import type {
  LinesFound,
  LinesWanted,
  LineWorkerMessage,
  LineWorkerRequest,
} from './protocol';

/*
 * The line worker: one picture's straight lines, on a thread of its own,
 * which the window ends once it answered (`render/lines.ts`).
 */

const scope = self as unknown as {
  postMessage(message: LineWorkerMessage): void;
  onmessage: ((event: MessageEvent<LineWorkerRequest>) => void) | null;
};

/** A picture in gray; where it is clear, on black, or `clear` when it is given. */
function grayOf(picture: ImageBitmap, clear?: number): Gray {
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
    if (clear !== undefined && data[i + 3] < 255) {
      gray[p] = clear;
      continue;
    }
    gray[p] =
      ((0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) *
        data[i + 3]) /
      255;
  }
  return { width, height, data: gray };
}

const LOOK: {
  [Want in LinesWanted]: (picture: ImageBitmap) => LinesFound[Want];
} = {
  lean: (picture) => leanOf(grayOf(picture)),
  uprights: (picture) => uprightLines(grayOf(picture)),
  upright: (picture) => gather(grayOf(picture, Number.NaN), false),
  square: (picture) => gather(grayOf(picture, Number.NaN), true),
};

scope.onmessage = ({ data: { picture, want } }) => {
  try {
    scope.postMessage({ found: LOOK[want](picture) });
  } catch (error) {
    scope.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
