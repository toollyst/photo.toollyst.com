import type { PathData } from '../core/path/vector-path';
import type { DxfDrawing } from '../dxf/read';
import type { TraceSettings } from '../trace/settings';
import type { TracedPicture } from '../trace/trace';
import type {
  TraceWorkerMessage,
  TraceWorkerRequest,
  TraceWorkerValue,
} from '../trace-worker/protocol';
import type { MaskBytes, PixelBytes } from './protocol';
import { WorkerPool } from './worker-pool';

/*
 * Main thread. Image Trace off the render worker: the render worker draws
 * the picture (`trace.ts`), the window hands its bytes to the trace worker
 * (`trace-worker/`), alone in its pool, started on first use. A trace of a
 * large, grainy picture takes minutes; there it holds up no photo, and it
 * can be stopped: only the window can end a worker, so the window holds
 * the trace worker itself rather than handing the render worker a port.
 * Traces go one at a time, so stopping one (which terminates the worker)
 * ends only that one; the next trace starts the worker again.
 */

/** What a stopped trace says: the person or the agent stopped it. */
export const TRACE_STOPPED = 'The trace was stopped.';

/** What a trace says when the trace worker stopped without saying why. */
export const TRACER_STOPPED = 'The image tracer stopped before it was done.';

/** A trace was stopped (`trace`'s signal fired): nothing came of it. */
export class TraceStoppedError extends Error {
  constructor() {
    super(TRACE_STOPPED);
    this.name = 'TraceStoppedError';
  }
}

/** Whether a trace failed because it was stopped. */
export const isTraceStopped = (error: unknown): boolean =>
  error instanceof Error && error.name === 'TraceStoppedError';

/** What stops a trace: an `AbortSignal`, or the director's `Signal`. */
export type StopSignal = {
  readonly aborted: boolean;
  addEventListener(
    type: 'abort',
    listener: () => void,
    options?: { once?: boolean },
  ): void;
  removeEventListener(type: 'abort', listener: () => void): void;
};

export type TraceOptions = {
  /** What it is doing meanwhile (English: the editor translates). */
  status?: (message: string) => void;
  /** Stops it: it rejects with `TraceStoppedError` and the worker ends. */
  signal?: StopSignal;
};

type Pending = {
  resolve: (value: TraceWorkerValue) => void;
  reject: (error: Error) => void;
  status?: (message: string) => void;
};

export class Tracer {
  private readonly pool: WorkerPool;
  private readonly pending = new Map<number, Pending>();
  /** Tests' holds waiting for the worker to start holding. */
  private readonly holding: (() => void)[] = [];
  private nextId = 1;
  /** The traces before the next one: it starts when they are over. */
  private line: Promise<void> = Promise.resolve();

  /** `start` starts the trace worker (its own `new Worker(new URL(…))`). */
  constructor(start: () => Worker) {
    this.pool = new WorkerPool({
      size: () => 1,
      start: () => start(),
      receive: (data) => this.receive(data as TraceWorkerMessage),
      lost: (error) => {
        for (const asked of this.pending.values()) asked.reject(error);
        this.pending.clear();
      },
      stopped: TRACER_STOPPED,
    });
  }

  /**
   * The picture `draw` gives (the render worker's, drawn when this trace's
   * turn comes) traced into shapes. Stopped by `signal`: it
   * rejects at once with `TraceStoppedError`, and the trace worker ends
   * if this trace was in it.
   */
  trace(
    draw: () => Promise<PixelBytes>,
    settings: TraceSettings,
    options?: TraceOptions,
  ): Promise<TracedPicture> {
    return this.inLine<PixelBytes, TracedPicture>(
      draw,
      (id, picture) => ({ type: 'trace', id, picture, settings }),
      options,
    );
  }

  /** The edge of the mask `draw` gives as a path, 0–1 of it and off it by no more than `within` pixels, in its turn as a trace is. */
  outline(
    draw: () => Promise<MaskBytes>,
    { within, ...options }: TraceOptions & { within?: number } = {},
  ): Promise<PathData> {
    return this.inLine<MaskBytes, PathData>(
      draw,
      (id, mask) => ({ type: 'outline', id, mask, within }),
      options,
    );
  }

  /** The drawing a DXF file is, in its turn as a trace is. */
  drawing(file: Blob): Promise<DxfDrawing> {
    return this.inLine<{ data: Uint8Array }, DxfDrawing>(
      async () => ({ data: new Uint8Array(await file.arrayBuffer()) }),
      (id, read) => ({ type: 'dxf', id, file: read }),
    );
  }

  /** What the worker replies to `ask` of what `draw` gives, when its turn comes. */
  private inLine<Drawn extends { data: ArrayBufferView }, Value>(
    draw: () => Promise<Drawn>,
    ask: (id: number, drawn: Drawn) => TraceWorkerRequest,
    { status, signal }: TraceOptions = {},
  ): Promise<Value> {
    if (signal?.aborted) return Promise.reject(new TraceStoppedError());
    return new Promise<Value>((resolve, reject) => {
      const state = { over: false, tracing: false };
      const finish = (end: () => void) => {
        if (state.over) return;
        state.over = true;
        signal?.removeEventListener('abort', stop);
        end();
      };
      const stop = () => {
        if (state.over) return;
        const { tracing } = state;
        finish(() => reject(new TraceStoppedError()));
        // In the worker: it ends with it (its wait fails, unheard).
        if (tracing) this.pool.fail(new TraceStoppedError());
      };
      signal?.addEventListener('abort', stop, { once: true });
      this.line = this.line.then(async () => {
        try {
          if (state.over) return;
          const drawn = await draw();
          // Stopped while it was drawn: the picture goes.
          if (state.over) return;
          state.tracing = true;
          const value = await this.ask(
            (id) => ask(id, drawn),
            [drawn.data.buffer as ArrayBuffer],
            status,
          );
          finish(() => resolve(value as Value));
        } catch (error) {
          finish(() =>
            reject(error instanceof Error ? error : new Error(String(error))),
          );
        }
      });
    });
  }

  /** For tests: the next trace holds the worker's thread `ms` first. Resolves when it starts holding. */
  hold(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.holding.push(resolve);
      this.post({ type: 'hold', ms });
    });
  }

  private post(request: TraceWorkerRequest, transfer: Transferable[] = []) {
    this.pool.start()[0].postMessage(request, transfer);
  }

  private ask(
    request: (id: number) => TraceWorkerRequest,
    transfer: Transferable[],
    status?: (message: string) => void,
  ): Promise<TraceWorkerValue> {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject, status });
      try {
        this.post(request(id), transfer);
      } catch (error) {
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  private receive(message: TraceWorkerMessage) {
    if (message.type === 'holding') {
      this.holding.shift()?.();
      return;
    }
    const asked = this.pending.get(message.id);
    if (!asked) return;
    if (message.type === 'progress') {
      asked.status?.(message.message);
      return;
    }
    this.pending.delete(message.id);
    if (message.value) {
      asked.resolve(message.value);
      return;
    }
    asked.reject(new Error(message.error ?? TRACER_STOPPED));
    // A tracer that failed (its memory, say) may not be whole: the next
    // trace starts a fresh one.
    this.pool.fail(new Error(TRACER_STOPPED));
  }
}
