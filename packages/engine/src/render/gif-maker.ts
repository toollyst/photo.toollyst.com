import type { GifPlan } from '../codecs/gif';
import type { GifReply, GifRequest } from '../gif-worker/protocol';

/** Pictures waiting in the worker at the most: a frame is some megabytes. */
const WAITING = 3;

/**
 * Main thread. One animated GIF, written by a worker of its own: `look` at
 * pictures of it for its colors, `add` its frames, then `done`. Each waits
 * only until the worker isn't far behind. `close` ends the worker, whatever
 * it was at.
 */
export class GifMaker {
  private readonly worker: Worker;
  private readonly asked: {
    resolve: (file: Uint8Array<ArrayBuffer> | undefined) => void;
    reject: (error: Error) => void;
  }[] = [];
  private failed: Error | null = null;
  private pending: Promise<unknown>[] = [];

  /** `start` starts the GIF worker (its own `new Worker(new URL(…))`). */
  constructor(start: () => Worker, plan: GifPlan) {
    this.worker = start();
    this.worker.onmessage = ({ data }: MessageEvent<GifReply>) => {
      const next = this.asked.shift();
      if (data.error) this.fail(new Error(data.error), next);
      else next?.resolve(data.file);
    };
    this.worker.onerror = (event) =>
      this.fail(new Error(event.message || 'Making the GIF stopped.'));
    void this.ask({ type: 'start', plan }).catch(() => {});
  }

  private fail(error: Error, first?: { reject: (error: Error) => void }) {
    this.failed ??= error;
    first?.reject(error);
    for (const { reject } of this.asked.splice(0)) reject(error);
  }

  private ask(request: GifRequest) {
    if (this.failed) return Promise.reject(this.failed);
    return new Promise<Uint8Array<ArrayBuffer> | undefined>(
      (resolve, reject) => {
        this.asked.push({ resolve, reject });
        this.worker.postMessage(
          request,
          'data' in request ? [request.data.buffer] : [],
        );
      },
    );
  }

  /** Hands a picture over, and waits while too many are there. */
  private async hand(request: GifRequest) {
    const asked = this.ask(request);
    asked.catch(() => {});
    this.pending.push(asked);
    if (this.pending.length > WAITING) await this.pending.shift();
  }

  /** Takes colors from a picture of it (handed over: the caller's is emptied). */
  look = (data: Uint8ClampedArray<ArrayBuffer>) =>
    this.hand({ type: 'look', data });

  /** The next frame (handed over), shown `delay` milliseconds. */
  add = (data: Uint8ClampedArray<ArrayBuffer>, delay: number) =>
    this.hand({ type: 'add', data, delay });

  /** The file, once every frame is in it. */
  async done(): Promise<Uint8Array<ArrayBuffer>> {
    const file = await this.ask({ type: 'done' });
    if (!file) throw new Error('Making the GIF stopped.');
    return file;
  }

  close() {
    this.fail(new Error('Making the GIF was called off.'));
    this.worker.terminate();
  }
}
