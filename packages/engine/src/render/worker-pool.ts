/*
 * Main thread. Workers apart from the render worker that start on first
 * use and serve it over ports of their own: the model worker (one) and the
 * file workers (a few, by the cores). The render worker asks for ports
 * (`given-ports.ts`); each worker gets one end as `{ type: 'port' }`, the
 * render worker the other. When one of them stops, all of them do: what
 * was asked of them fails, and the next use starts them again.
 */

export type WorkerPoolOptions = {
  /** How many workers to start. */
  size: () => number;
  /** Starts the `k`th worker (each its own `new Worker(new URL(…))`). */
  start: (k: number) => Worker;
  /** A message a worker sends the window. */
  receive?: (data: unknown) => void;
  /** They stopped: what was asked of them fails. */
  lost: (error: Error) => void;
  /** What a stop says when the worker gives no reason. */
  stopped: string;
};

export class WorkerPool {
  private workers: Worker[] | null = null;

  constructor(private readonly options: WorkerPoolOptions) {}

  /** The workers when started. */
  get running(): readonly Worker[] {
    return this.workers ?? [];
  }

  /** The workers, started now if they are not yet. */
  start(): readonly Worker[] {
    if (this.workers) return this.workers;
    const { size, start, receive } = this.options;
    const count = Math.max(1, size());
    this.workers = Array.from({ length: count }, (_, k) => {
      const worker = start(k);
      if (receive) worker.onmessage = ({ data }) => receive(data);
      worker.onerror = (event) => {
        if (!this.workers?.includes(worker)) return;
        this.fail(new Error(event.message || this.options.stopped));
      };
      return worker;
    });
    return this.workers;
  }

  /**
   * A port to each worker, started now if they are not yet, for another
   * thread to ask on: the workers get the other ends.
   */
  ports(): MessagePort[] {
    return this.start().map((worker) => {
      const channel = new MessageChannel();
      worker.postMessage({ type: 'port', port: channel.port1 }, [
        channel.port1,
      ]);
      return channel.port2;
    });
  }

  /** One stopped (out of memory, say): all stop, and what was asked of them fails. */
  fail(error: Error) {
    for (const worker of this.workers ?? []) worker.terminate();
    this.workers = null;
    this.options.lost(error);
  }
}

/** File workers for this machine: the cores but two (the window's, the render worker's), 1–8. */
export function fileWorkerCount(cores: number | undefined): number {
  return Math.min(8, Math.max(1, (cores || 4) - 2));
}
