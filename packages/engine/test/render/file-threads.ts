import { Worker as NodeWorker } from 'node:worker_threads';

import { connectFiles, filePorts, filesLost } from '../../src/render/files';
import { WorkerPool } from '../../src/render/worker-pool';

/*
 * The file workers as Node threads running the file worker's own
 * `serveFiles` (file-thread.mjs), started and stopped by the same pool the
 * window uses, and handed to this thread's `files.ts` as the window hands
 * them to the render worker.
 */

/** A Node thread running the file worker, as a window's Worker. */
function fileThread(): Worker {
  const thread = new NodeWorker(new URL('./file-thread.mjs', import.meta.url));
  const worker = {
    onmessage: null as ((event: { data: unknown }) => void) | null,
    onerror: null as ((event: { message: string }) => void) | null,
    postMessage: (message: unknown, transfer?: Transferable[]) =>
      thread.postMessage(message, transfer),
    terminate: () => {
      void thread.terminate();
    },
  };
  thread.on('message', (data) => worker.onmessage?.({ data }));
  thread.on('error', (error) => worker.onerror?.({ message: error.message }));
  return worker as unknown as Worker;
}

/** `size` file threads for this thread's `files.ts`, started on its first ask. */
export function fileThreads(size: number) {
  /** Threads that said they were ready, waited on. */
  const readies: (() => void)[] = [];
  const pool = new WorkerPool({
    size: () => size,
    start: fileThread,
    receive: () => readies.shift()?.(),
    // As the window does: the render worker hears they stopped.
    lost: () => filesLost(),
    stopped: 'Saving the pixels stopped.',
  });
  let asked = 0;
  const given: MessagePort[] = [];
  connectFiles((message) => {
    if (message.type !== 'file-ports') return;
    asked++;
    // The window answers later, as a message.
    setTimeout(() => {
      const ports = pool.ports();
      given.push(...ports);
      filePorts(ports);
    });
  });
  return {
    pool,
    /** Times the render worker asked for the workers. */
    asked: () => asked,
    /** Tells every running thread `message`, and waits until each has it. */
    tellAll: (message: { type: string }) =>
      Promise.all(
        pool.running.map(
          (worker) =>
            new Promise<void>((resolve) => {
              readies.push(resolve);
              worker.postMessage(message);
              worker.postMessage({ type: 'ready' });
            }),
        ),
      ),
    close() {
      pool.fail(new Error('Done.'));
      for (const port of given) port.close();
    },
  };
}
