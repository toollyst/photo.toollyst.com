import {
  AVIF_STOPPED,
  type AvifJob,
  type AvifWorkerMessage,
  type AvifWorkerRequest,
} from '../avif-worker/protocol';
import { WorkerPool } from './worker-pool';

/*
 * Main thread. AVIFs encoded off the render worker: it hands the window
 * the picture (`avif-asks.ts`), the window the AVIF worker
 * (`avif-worker/`), alone in its pool, started on first use. Only the
 * window can end a worker, and encoding can't be stopped any other way, so
 * the window holds it, as the trace worker (`tracer.ts`). One picture at a
 * time: cancelling one (which terminates the worker) ends only that one.
 * A while after the last it ends too: what it took for a large picture
 * (hundreds of MB) is given back only so.
 */

/** How long the worker stays after its last picture: a size limit asks for several. */
const IDLE_MS = 10_000;

type Asked = {
  id: number;
  job: AvifJob;
  done: (reply: { file?: Uint8Array<ArrayBuffer>; error?: string }) => void;
};

export class AvifEncoder {
  private readonly pool: WorkerPool;
  /** The one in the worker, then those waiting their turn. */
  private line: Asked[] = [];
  private idle: ReturnType<typeof setTimeout> | undefined;

  /** `start` starts the AVIF worker (its own `new Worker(new URL(…))`). */
  constructor(start: () => Worker) {
    this.pool = new WorkerPool({
      size: () => 1,
      start: () => start(),
      receive: (data) => {
        const { id, file, error } = data as AvifWorkerMessage;
        // One that failed (its memory, say) may not be whole.
        if (error) this.renew();
        this.end(id, { file, error });
      },
      lost: (error) => {
        const [now] = this.line;
        if (now) this.end(now.id, { error: error.message });
      },
      stopped: AVIF_STOPPED,
    });
  }

  /** Encodes when its turn comes; `done` hears the file, or why there is none. */
  encode(id: number, job: AvifJob, done: Asked['done']) {
    this.line.push({ id, job, done });
    if (this.line.length === 1) this.next();
  }

  /** Not wanted any more: it goes from the line, or its worker ends. Nothing is told of it. */
  stop(id: number) {
    const at = this.line.findIndex((asked) => asked.id === id);
    if (at < 0) return;
    this.line.splice(at, 1);
    if (at > 0) return;
    // In the worker: it ends with it, and the next starts another.
    this.renew();
    this.next();
  }

  /** Ends the worker, those in the line kept for the next one. */
  private renew() {
    const { line } = this;
    this.line = [];
    this.pool.fail(new Error(AVIF_STOPPED));
    this.line = line;
  }

  private next() {
    const [now] = this.line;
    clearTimeout(this.idle);
    if (!now) {
      this.idle = setTimeout(() => this.renew(), IDLE_MS);
      return;
    }
    const { data } = now.job.picture;
    const request: AvifWorkerRequest = {
      type: 'encode',
      id: now.id,
      job: now.job,
    };
    try {
      this.pool.start()[0].postMessage(request, [data.buffer]);
    } catch (error) {
      this.end(now.id, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private end(id: number, reply: Parameters<Asked['done']>[0]) {
    const [now] = this.line;
    if (now?.id !== id) return;
    this.line.shift();
    now.done(reply);
    this.next();
  }
}
