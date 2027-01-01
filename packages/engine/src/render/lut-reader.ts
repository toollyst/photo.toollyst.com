import type {
  ColorsToFit,
  LutAsk,
  LutWorkerMessage,
  LutWorkerRequest,
  ReadLut,
} from '../lut-worker/protocol';
import type { StopSignal } from './tracer';
import { WorkerPool } from './worker-pool';

/*
 * Main thread. `.cube` files read off the window, in a worker of their own
 * (`lut-worker/`), alone in its pool, started on first use: a large one
 * takes seconds. One at a time, so stopping one (which ends the worker) ends
 * only that one; the next starts the worker again. What the person waits for
 * (a LUT pressed) goes before the files being put in the library.
 */

/** A read was stopped (its signal fired): nothing came of it. */
export class LutStoppedError extends Error {
  constructor() {
    super('Reading the LUT was stopped.');
    this.name = 'LutStoppedError';
  }
}

/** Whether a read failed because it was stopped. */
export const isLutStopped = (error: unknown): boolean =>
  error instanceof Error && error.name === 'LutStoppedError';

/** What a read says when the worker stopped without saying why. */
const READER_STOPPED = 'Reading the LUT stopped before it was done.';

export type ReadLutOptions = {
  /** The whole table too (`ReadLut.table`), to put on a photo or to keep. */
  whole?: boolean;
  /** Before the others that wait: the person waits for it. */
  first?: boolean;
  /** Stops it: it rejects with `LutStoppedError`. */
  signal?: StopSignal;
};

type Asked = {
  ask: LutAsk;
  first: boolean;
  resolve: (made: ReadLut | Blob) => void;
  reject: (error: Error) => void;
};

/** How long the worker is kept with nothing to read: what it read holds memory. */
const IDLE_MS = 5000;

export class LutReader {
  private readonly pool: WorkerPool;
  private readonly waiting: Asked[] = [];
  private reading: (Asked & { id: number }) | null = null;
  private nextId = 1;
  private idle: ReturnType<typeof setTimeout> | undefined;

  /** `start` starts the LUT worker (its own `new Worker(new URL(…))`). */
  constructor(start: () => Worker) {
    this.pool = new WorkerPool({
      size: () => 1,
      start: () => start(),
      receive: (data) => this.receive(data as LutWorkerMessage),
      lost: (error) => {
        const lost = this.reading;
        this.reading = null;
        lost?.reject(error);
        this.next();
      },
      stopped: READER_STOPPED,
    });
  }

  /** The file's table, when its turn comes; throws what is wrong with it. */
  read(
    file: Blob,
    { whole = false, first = false, signal }: ReadLutOptions = {},
  ): Promise<ReadLut> {
    return this.turn({ type: 'read', file, whole }, first, signal);
  }

  /** The `.cube` file of a table that does to colors what was done to these; the person waits for it. */
  fit(colors: ColorsToFit): Promise<Blob> {
    return this.turn({ type: 'fit', ...colors }, true);
  }

  private turn<Made extends ReadLut | Blob>(
    ask: LutAsk,
    first: boolean,
    signal?: StopSignal,
  ): Promise<Made> {
    if (signal?.aborted) return Promise.reject(new LutStoppedError());
    return new Promise<Made>((resolve, reject) => {
      const over = () => signal?.removeEventListener('abort', stop);
      const asked: Asked = {
        ask,
        first,
        resolve: (made) => {
          over();
          resolve(made as Made);
        },
        reject: (error) => {
          over();
          reject(error);
        },
      };
      const stop = () => {
        // In the worker: it ends with it.
        if (this.reading?.reject === asked.reject) {
          this.pool.fail(new LutStoppedError());
          return;
        }
        const at = this.waiting.indexOf(asked);
        if (at < 0) return;
        this.waiting.splice(at, 1);
        asked.reject(new LutStoppedError());
      };
      signal?.addEventListener('abort', stop, { once: true });
      const behind = first ? this.waiting.findIndex((each) => !each.first) : -1;
      this.waiting.splice(behind < 0 ? this.waiting.length : behind, 0, asked);
      this.next();
    });
  }

  /** The next file goes to the worker, once it has none. */
  private next() {
    clearTimeout(this.idle);
    if (this.reading) return;
    const asked = this.waiting.shift();
    if (!asked) {
      if (!this.pool.running.length) return;
      this.idle = setTimeout(
        () => this.pool.fail(new Error(READER_STOPPED)),
        IDLE_MS,
      );
      return;
    }
    const id = this.nextId++;
    this.reading = { ...asked, id };
    try {
      this.pool.start()[0].postMessage({
        id,
        ...asked.ask,
      } satisfies LutWorkerRequest);
    } catch (error) {
      this.reading = null;
      asked.reject(error instanceof Error ? error : new Error(String(error)));
      this.next();
    }
  }

  private receive(message: LutWorkerMessage) {
    const asked = this.reading;
    if (asked?.id !== message.id) return;
    this.reading = null;
    if ('value' in message) asked.resolve(message.value);
    else asked.reject(new Error(message.error));
    this.next();
  }
}
