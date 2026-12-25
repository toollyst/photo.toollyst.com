import type {
  LinesFound,
  LinesWanted,
  LineWorkerMessage,
  LineWorkerRequest,
} from '../line-worker/protocol';

/**
 * Main thread. The straight lines of a picture (`filters/straight-lines.ts`),
 * looked for in a worker of its own that `start` starts and that ends with
 * its answer. The picture is handed over: it is the worker's to close.
 */
export function findLines<Want extends LinesWanted>(
  start: () => Worker,
  picture: ImageBitmap,
  want: Want,
): Promise<LinesFound[Want]> {
  const worker = start();
  return new Promise<LinesFound[Want]>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<LineWorkerMessage>) => {
      if ('error' in data) reject(new Error(data.error));
      else resolve(data.found as LinesFound[Want]);
    };
    worker.onerror = (event) =>
      reject(new Error(event.message || 'Looking for lines stopped.'));
    worker.postMessage({ picture, want } satisfies LineWorkerRequest, [
      picture,
    ]);
  }).finally(() => worker.terminate());
}
