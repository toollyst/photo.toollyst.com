import type {
  AreaMeasured,
  MeasureMessage,
  MeasureRequest,
} from '../measure-worker/protocol';

/**
 * Main thread. A selection's numbers, worked out in a worker of its own that
 * `start` starts and that ends with its answer. The selection's pixels and
 * the picture are handed over.
 */
export function measureArea(
  start: () => Worker,
  request: MeasureRequest,
): Promise<AreaMeasured> {
  const worker = start();
  return new Promise<AreaMeasured>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<MeasureMessage>) => {
      if ('error' in data) reject(new Error(data.error));
      else resolve(data.measured);
    };
    worker.onerror = (event) =>
      reject(new Error(event.message || 'Measuring stopped.'));
    worker.postMessage(request, [
      request.mask.buffer as ArrayBuffer,
      ...(request.picture ? [request.picture] : []),
    ]);
  }).finally(() => worker.terminate());
}
