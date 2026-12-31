import { eyePixels } from '../layers/face/open-eyes';
import type { EyesMessage, EyesRequest } from './protocol';

/*
 * The eyes worker: one face's open eyes, on a thread of its own, which the
 * window ends once it answered (`render/eyes.ts`).
 */

const scope = self as unknown as {
  postMessage(message: EyesMessage, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<EyesRequest>) => void) | null;
};

scope.onmessage = ({ data: { laid, own, theirs } }) => {
  try {
    const made = eyePixels(laid, own, theirs);
    scope.postMessage({ made }, [made.pixels.data.buffer]);
  } catch (error) {
    scope.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
