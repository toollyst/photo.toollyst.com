import { joinParts } from '../models/fetch';
import type {
  FileWork,
  FileWorkerMessage,
  FileWorkerRequest,
} from './protocol';
import { serveFiles } from './serve';
import { smallPicture } from './small';

/*
 * A file worker, one of a few the window starts (`render/worker-pool.ts`):
 * it deflates and inflates the bands of the float TIFFs the render worker
 * writes and reads, on a thread of its own, so seconds of Deflate hold up
 * no photo's preview or calculation (RT-140), and makes one file of a
 * model's download and a work's thumbnail, so the window is not held by
 * them.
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

const make = async (asked: FileWork) =>
  asked.type === 'join'
    ? { joined: await joinParts(asked.parts) }
    : { small: await smallPicture(asked.file, asked.width, asked.height) };

scope.onmessage = async ({ data }) => {
  if (data.type === 'port') serveFiles(data.port, holdOnce);
  else if (data.type === 'hold') hold = data.ms;
  else {
    const { id } = data;
    try {
      scope.postMessage({ type: 'made', id, ...(await make(data)) });
    } catch (error) {
      scope.postMessage({
        type: 'made',
        id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
};
