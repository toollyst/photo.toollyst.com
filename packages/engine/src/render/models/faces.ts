import { unpack } from '../../answer-worker/packed';
import {
  hasLivePaintGraph,
  keepLivePaintGraph,
  keyOfDrawing,
  type LivePaintDrawing,
} from '../../layers/live-paint/graph';
import { askApart, type StartAnswer } from '../ask-apart';

type Working = {
  /** How many wait for it. */
  wanted: number;
  done: Promise<void>;
  stop: () => void;
};

/** The drawings being worked out, each once however many ask. */
const working = new Map<string, Working>();

function work(start: StartAnswer, drawing: LivePaintDrawing): Working {
  const wanted = new AbortController();
  const done = askApart(start, 'faces', drawing, wanted.signal).then((packed) =>
    keepLivePaintGraph(drawing, unpack(packed)),
  );
  // Whoever still waits hears of it; with no one left it is no one's error.
  done.catch(() => {});
  return { wanted: 0, done, stop: () => wanted.abort() };
}

/**
 * Main thread. Has a drawing's faces and edges at hand (`livePaintLayout`
 * then gives them at once), worked out in a worker of its own that `start`
 * starts and that ends with its answer, or once no one wants it (`signal`).
 */
export async function findFaces(
  start: StartAnswer,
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
