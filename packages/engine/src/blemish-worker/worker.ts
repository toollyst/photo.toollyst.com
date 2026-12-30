import { faceBlemishes } from '../layers/face/blemishes';
import type { BlemishMessage, BlemishRequest } from './protocol';

/*
 * The blemish worker: the marks on one picture's faces, on a thread of its
 * own, which the window ends once it answered (`render/blemishes.ts`).
 */

const scope = self as unknown as {
  postMessage(message: BlemishMessage): void;
  onmessage: ((event: MessageEvent<BlemishRequest>) => void) | null;
};

scope.onmessage = ({ data: { faces } }) => {
  try {
    scope.postMessage({ found: faces.flatMap(faceBlemishes) });
  } catch (error) {
    scope.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
