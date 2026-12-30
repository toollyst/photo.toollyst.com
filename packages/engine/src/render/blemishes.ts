import type {
  BlemishMessage,
  BlemishRequest,
} from '../blemish-worker/protocol';
import type { BlemishFace, FaceBlemish } from '../layers/face/blemishes';

/**
 * Main thread. The marks on the skin of faces (`layers/face/blemishes.ts`),
 * looked for in a worker of its own that `start` starts and that ends with
 * its answer. The faces' pixels are handed over.
 */
export function blemishesOf(
  start: () => Worker,
  faces: readonly BlemishFace[],
): Promise<FaceBlemish[]> {
  const worker = start();
  return new Promise<FaceBlemish[]>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<BlemishMessage>) => {
      if ('error' in data) reject(new Error(data.error));
      else resolve(data.found);
    };
    worker.onerror = (event) =>
      reject(new Error(event.message || 'Looking for blemishes stopped.'));
    worker.postMessage(
      { faces } satisfies BlemishRequest,
      faces.map(({ data }) => data.buffer as ArrayBuffer),
    );
  }).finally(() => worker.terminate());
}
