import type {
  EyesMade,
  EyesMessage,
  EyesRequest,
} from '../eyes-worker/protocol';

/**
 * Main thread. The open eyes of one picture made ready for a face of another
 * (`layers/face/open-eyes.ts`), in a worker of its own that `start` starts
 * and that ends with its answer. Both pictures' pixels are handed over.
 */
export function openEyesOf(
  start: () => Worker,
  request: EyesRequest,
): Promise<EyesMade> {
  const worker = start();
  return new Promise<EyesMade>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<EyesMessage>) => {
      if ('error' in data) reject(new Error(data.error));
      else resolve(data.made);
    };
    worker.onerror = (event) =>
      reject(new Error(event.message || 'Laying the eyes stopped.'));
    worker.postMessage(request, [
      request.own.data.buffer as ArrayBuffer,
      request.theirs.data.buffer as ArrayBuffer,
    ]);
  }).finally(() => worker.terminate());
}
