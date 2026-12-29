import { unpack } from '../faces-worker/packed';
import type {
  FacesWorkerMessage,
  FacesWorkerRequest,
} from '../faces-worker/protocol';
import {
  hasLivePaintGraph,
  keepLivePaintGraph,
  keyOfDrawing,
  type LivePaintDrawing,
} from '../layers/live-paint/graph';

type Working = {
  /** How many wait for it. */
  wanted: number;
  done: Promise<void>;
  stop: () => void;
};

/** The drawings being worked out, each once however many ask. */
const working = new Map<string, Working>();

function work(start: () => Worker, drawing: LivePaintDrawing): Working {
  const worker = start();
  const done = new Promise<void>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<FacesWorkerMessage>) => {
      if ('error' in data) return reject(new Error(data.error));
      keepLivePaintGraph(drawing, unpack(data.packed));
      resolve();
    };
    worker.onerror = (event) =>
      reject(new Error(event.message || 'Working out the faces stopped.'));
    worker.postMessage(drawing satisfies FacesWorkerRequest);
  }).finally(() => worker.terminate());
  // Whoever still waits hears of it; with no one left it is no one's error.
  done.catch(() => {});
  return { wanted: 0, done, stop: () => worker.terminate() };
}

/**
 * Main thread. Has a drawing's faces and edges at hand (`livePaintLayout`
 * then gives them at once), worked out in a worker of its own that `start`
 * starts and that ends with its answer, or once no one wants it (`signal`).
 */
export async function findFaces(
  start: () => Worker,
  drawing: LivePaintDrawing,
  signal?: AbortSignal,
): Promise<void> {
  if (hasLivePaintGraph(drawing)) return;
  signal?.throwIfAborted();
  const key = keyOfDrawing(drawing);
  const now = working.get(key) ?? work(start, drawing);
  working.set(key, now);
  now.wanted++;
  try {
    await Promise.race([
      now.done,
      new Promise<never>((_, reject) =>
        signal?.addEventListener('abort', () => reject(signal.reason), {
          once: true,
        }),
      ),
    ]);
  } finally {
    now.wanted--;
    if (!now.wanted && working.get(key) === now) {
      working.delete(key);
      now.stop();
    }
  }
}
