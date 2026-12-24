import { encodeAvif, loadAvifEncoder } from './encoder';
import type { AvifWorkerMessage, AvifWorkerRequest } from './protocol';

/*
 * The AVIF worker, which the window starts on first use
 * (`render/avif-encoder.ts`): encodes one picture at a time, so making an
 * AVIF of a large photo (seconds) holds up neither the photos nor the
 * window, and the window can end it when the export is cancelled; the next
 * AVIF starts it again.
 */

const scope = self as unknown as {
  postMessage(message: AvifWorkerMessage, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<AvifWorkerRequest>) => void) | null;
};

scope.onmessage = async ({ data: { id, job } }) => {
  try {
    const file = encodeAvif(await loadAvifEncoder(), job);
    scope.postMessage({ type: 'reply', id, file }, [file.buffer]);
  } catch (error) {
    scope.postMessage({
      type: 'reply',
      id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
