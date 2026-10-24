import type { FileWorkerMessage, FileWorkerRequest } from './protocol';
import { serveFiles } from './serve';

/*
 * A file worker, one of a few the window starts (`render/worker-pool.ts`):
 * it deflates and inflates the bands of the float TIFFs the render worker
 * writes and reads, on a thread of its own, so seconds of Deflate hold up
 * no photo's preview or calculation (RT-140).
 */

const scope = self as unknown as {
  postMessage(message: FileWorkerMessage): void;
  onmessage: ((event: MessageEvent<FileWorkerRequest>) => void) | null;
};

/** A test's hold for the next band, in ms. */
let hold = 0;

function holdOnce() {
  if (!hold) return;
  const until = Date.now() + hold;
  hold = 0;
  scope.postMessage({ type: 'holding' });
  while (Date.now() < until) {
    // Holds the thread, as a long Deflate does.
  }
}

scope.onmessage = ({ data }) => {
  if (data.type === 'port') serveFiles(data.port, holdOnce);
  else hold = data.ms;
};
