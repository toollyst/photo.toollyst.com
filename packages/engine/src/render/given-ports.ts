/*
 * Worker only (and tests). Ports to workers apart from this one, which the
 * main thread starts on first use and hands over (`worker-pool.ts`): the
 * model worker (`onnx.ts`), the file workers (`files.ts`). The first
 * question asks for them; each question waits for its answer by id. When
 * those workers stop, every question waiting fails, and the next one asks
 * for them again, which starts them again.
 */

/** What the workers answer on a port. */
export type PortReply = { id: number; value?: unknown; error?: string };

type Waiting = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

export class GivenPorts<Request> {
  private ports: Promise<MessagePort[]> | null = null;
  /** The question for the ports still waiting on the main thread's answer. */
  private give: Waiting | null = null;
  private nextId = 1;
  private readonly waiting = new Map<number, Waiting>();

  /**
   * `askForPorts` asks the main thread for them (false when there is no
   * one to ask: `unavailable` says so); `stopped` is what a question says
   * when they stop. `hear` gets what the workers tell unasked (no `id`).
   */
  constructor(
    private readonly askForPorts: () => boolean,
    private readonly stopped: string,
    private readonly unavailable: string,
    private readonly hear?: (data: unknown) => void,
  ) {}

  /**
   * The main thread's answer: the ports, one a worker. Given unasked (the
   * main thread started the workers for its own questions), they are kept
   * for the first question.
   */
  given(ports: MessagePort[]) {
    for (const port of ports) {
      port.onmessage = ({ data }: MessageEvent<PortReply>) => {
        if (typeof data?.id !== 'number') {
          this.hear?.(data);
          return;
        }
        const asked = this.waiting.get(data.id);
        if (!asked) return;
        this.waiting.delete(data.id);
        if (data.error !== undefined) asked.reject(new Error(data.error));
        else asked.resolve(data.value);
      };
    }
    if (this.give) this.give.resolve(ports);
    else this.ports ??= Promise.resolve(ports);
    this.give = null;
  }

  /** The workers stopped: what was asked of them fails, the next use asks again. */
  lost() {
    const error = new Error(this.stopped);
    // Not answered yet: it fails too, and is not kept for the next use.
    this.give?.reject(error);
    this.ports = null;
    this.give = null;
    for (const asked of this.waiting.values()) asked.reject(error);
    this.waiting.clear();
  }

  /** The ports, asked for on first use. */
  get(): Promise<MessagePort[]> {
    if (!this.ports) {
      const ports = new Promise<MessagePort[]>((resolve, reject) => {
        this.give = { resolve: resolve as (value: unknown) => void, reject };
      });
      if (!this.askForPorts()) {
        this.give = null;
        return Promise.reject(new Error(this.unavailable));
      }
      this.ports = ports;
    }
    return this.ports;
  }

  /** Tells the workers something they don't answer, when there are any. */
  tell(note: Request) {
    this.ports?.then(
      (ports) => {
        for (const port of ports) port.postMessage(note);
      },
      () => undefined,
    );
  }

  /** Asks one of the ports; `transfer` is handed over with the question. */
  ask<T>(
    port: MessagePort,
    request: (id: number) => Request,
    transfer: Transferable[] = [],
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = this.nextId++;
      this.waiting.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      port.postMessage(request(id), transfer);
    });
  }
}
