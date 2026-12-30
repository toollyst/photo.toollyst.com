import type {
  LineSet,
  TypeMessage,
  TypeRequest,
} from '../type-worker/protocol';

/** The worker goes once nothing was asked of it this long, in ms, and its fonts with it. */
const IDLE = 30_000;

/**
 * Main thread. Lines of a picture taken apart, and the fonts they may be
 * set in, in a worker of their own (`type-worker/`), started for the first
 * and kept a while for the next: the fonts loaded for one are there for the
 * others.
 */
export class LineSetter {
  private worker: Worker | null = null;
  private leaving: ReturnType<typeof setTimeout> | undefined;
  private last = 0;
  private readonly waiting = new Map<
    number,
    { resolve(found: LineSet | null): void; reject(error: Error): void }
  >();

  constructor(private readonly start: () => Worker) {}

  /** A line taken apart. The strip's pixels are handed over. */
  set(request: TypeRequest): Promise<LineSet | null> {
    clearTimeout(this.leaving);
    this.worker ??= this.started();
    const id = ++this.last;
    const { worker } = this;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      worker.postMessage({ id, ...request }, [
        request.strip.data.buffer as ArrayBuffer,
      ]);
    });
  }

  private started(): Worker {
    const worker = this.start();
    worker.onmessage = ({ data }: MessageEvent<TypeMessage>) => {
      const asked = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if ('error' in data) asked?.reject(new Error(data.error));
      else asked?.resolve(data.found);
      if (!this.waiting.size) {
        this.leaving = setTimeout(() => this.leave(), IDLE);
      }
    };
    worker.onerror = (event) => {
      const error = new Error(event.message || 'Looking for the font stopped.');
      for (const { reject } of this.waiting.values()) reject(error);
      this.waiting.clear();
      this.leave();
    };
    return worker;
  }

  private leave() {
    this.worker?.terminate();
    this.worker = null;
  }
}
