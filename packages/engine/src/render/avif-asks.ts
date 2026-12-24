import type { AvifJob } from '../avif-worker/protocol';
import type { WorkerMessage } from './protocol';

/*
 * Worker only. An AVIF asked of the AVIF worker, through the window that
 * holds it (`avif-encoder.ts`): this thread goes on with other photos
 * meanwhile. `stop` takes it back when what it is for is not wanted any
 * more (a cancelled export, a newer run).
 */

let post: (message: WorkerMessage, transfer: Transferable[]) => void = () => {};
const asks = new Map<
  number,
  {
    resolve: (file: Uint8Array<ArrayBuffer>) => void;
    reject: (e: Error) => void;
  }
>();
let nextId = 1;

/** The render worker's way to the window. */
export function connectAvif(to: typeof post) {
  post = to;
}

export type AvifAsk = {
  file: Promise<Uint8Array<ArrayBuffer>>;
  stop: () => void;
};

/** The picture (its samples handed over) as an AVIF. */
export function askAvif(job: AvifJob): AvifAsk {
  const id = nextId++;
  const file = new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    asks.set(id, { resolve, reject });
    post({ type: 'avif', id, job }, [job.picture.data.buffer]);
  });
  const stop = () => {
    const ask = asks.get(id);
    if (!ask) return;
    asks.delete(id);
    post({ type: 'avif-stop', id }, []);
    ask.reject(new Error('This AVIF is not wanted any more.'));
  };
  return { file, stop };
}

/** The window's answer (`avif`). */
export function avifMade(
  id: number,
  file: Uint8Array<ArrayBuffer> | undefined,
  error: string | undefined,
) {
  const ask = asks.get(id);
  asks.delete(id);
  if (file) ask?.resolve(file);
  else ask?.reject(new Error(error ?? 'The AVIF couldn’t be made.'));
}
