/*
 * Model worker only (and tests). The models this worker keeps loaded, and
 * what they hold (high-bit-pipeline.md §3, RT-186). It counts in the
 * engine's one memory budget (the user, 2026-10-24: 70 % of RAM in all):
 * the worker tells the render worker what it holds over the model port,
 * the render worker's cache makes room for it, and when the budget is
 * short asks for room back (`make-room`), which lets go of the least
 * recently used idle models. A model unused for `IDLE_MS` goes too. None
 * goes while it opens or runs; one let go opens again from the device's
 * files when next asked.
 *
 * What a model holds is estimated (nothing cheap measures it): from the
 * bytes of its files and its runner (`onnxFootprint`,
 * `mediapipeFootprint`), and what its largest run took and gave, which the
 * runtime's arena or GPU buffer cache keeps after it (`RUN_COPIES`). A
 * runtime's WebAssembly memory never shrinks, so letting a model go gives
 * its part there to the next model, not back to the machine: each memory
 * counts at its high-water mark, and only the GPU part of an idle model is
 * what letting it go gives back (`ModelsHeld.idle`).
 */

/** What a loaded model holds. */
export type Footprint = {
  /** The runtime whose WebAssembly memory it lives in (one per runtime build). */
  heap: string;
  /** Bytes in that memory while it is loaded. */
  inHeap: number;
  /** Bytes more in that memory while it opens. */
  opening: number;
  /** Bytes on the GPU while it is loaded (the same RAM on Apple silicon). */
  onGpu: number;
  /** Where what a run leaves behind is kept. */
  runsOn: 'heap' | 'gpu';
};

/** What the models hold, and what letting go of the idle ones would give back. */
export type ModelsHeld = { bytes: number; idle: number };

/** A model opened: what runs it, and how to let it go. */
export type Opened<T> = { value: T; release(): Promise<void> | void };

/** How long a model may sit unused before it is let go. */
export const IDLE_MS = 5 * 60_000;

/** What a run leaves in the runtime (its arena, its GPU buffer cache), as a multiple of its inputs and outputs. */
export const RUN_COPIES = 4;

/**
 * An ONNX Runtime Web session, from the bytes of its graph and weights:
 * - on the CPU (WebAssembly), the weights live in the runtime's memory and
 *   its kernels keep a packed copy of most of them: twice the weights; the
 *   model's bytes are copied in while it opens;
 * - on WebGPU, the weights go up to GPU buffers once; while it opens, the
 *   model's bytes and the weights read out of them sit in the runtime's
 *   memory (twice), which keeps that mark.
 */
export function onnxFootprint(
  weights: number,
  gpu: boolean,
  heap: string,
): Footprint {
  return gpu
    ? { heap, inHeap: 0, opening: 2 * weights, onGpu: weights, runsOn: 'gpu' }
    : { heap, inHeap: 2 * weights, opening: weights, onGpu: 0, runsOn: 'heap' };
}

/** A MediaPipe task on the CPU, from its model's bytes: as an ONNX session on the CPU. */
export const mediapipeFootprint = (bytes: number): Footprint =>
  onnxFootprint(bytes, false, 'mediapipe');

const NOTHING: Footprint = {
  heap: '',
  inHeap: 0,
  opening: 0,
  onGpu: 0,
  runsOn: 'heap',
};

type Entry = {
  key: string;
  footprint: Footprint;
  loading: Promise<Opened<unknown>>;
  opened: Opened<unknown> | null;
  /** Uses under way (opening counts): while any are, it stays. */
  runs: number;
  /** When it was last used. */
  used: number;
  /** The largest run's inputs and outputs, in bytes. */
  ran: number;
  /** Let go: released once its uses end. */
  leaving: boolean;
};

export class HeldModels {
  private readonly entries = new Map<string, Entry>();
  /** Let go while in use: held until their uses end. */
  private readonly leaving = new Set<Entry>();
  /** Each runtime memory's high-water mark. */
  private readonly peaks = new Map<string, number>();
  private listener: ((held: ModelsHeld) => void) | null = null;
  private said = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly idleMs: number;

  constructor(options: { idleMs?: number } = {}) {
    this.idleMs = options.idleMs ?? IDLE_MS;
  }

  /** Told whenever what the models hold changes. */
  whenChanged(listener: (held: ModelsHeld) => void) {
    this.listener = listener;
  }

  /**
   * Runs `work` with model `key`, opened by `open` unless it is loaded.
   * `open` says what the model will hold (`expect`) before the heavy part,
   * so the budget makes room first; `work` may say how many bytes its run
   * took and gave (`ran`).
   */
  async use<T, R>(
    key: string,
    open: (expect: (footprint: Footprint) => void) => Promise<Opened<T>>,
    work: (value: T, ran: (bytes: number) => void) => Promise<R> | R,
  ): Promise<R> {
    const entry = this.entries.get(key) ?? this.open(key, open);
    entry.runs++;
    // Not idle any more.
    this.tell();
    try {
      const { value } = await entry.loading;
      return await work(value as T, (bytes) => {
        if (bytes <= entry.ran) return;
        entry.ran = bytes;
        this.tell();
      });
    } finally {
      entry.runs--;
      entry.used = Date.now();
      if (entry.leaving && entry.runs === 0) this.release(entry);
      this.tell();
      this.schedule();
    }
  }

  /** What the models hold now. */
  held(): ModelsHeld {
    let gpu = 0;
    let idle = 0;
    const live = new Map<string, number>();
    for (const entry of [...this.entries.values(), ...this.leaving]) {
      const { footprint } = entry;
      const onGpu = this.onGpu(entry);
      const run = footprint.runsOn === 'heap' ? RUN_COPIES * entry.ran : 0;
      const inHeap =
        footprint.inHeap + run + (entry.opened ? 0 : footprint.opening);
      gpu += onGpu;
      if (this.idle(entry)) idle += onGpu;
      if (footprint.heap) {
        live.set(footprint.heap, (live.get(footprint.heap) ?? 0) + inHeap);
      }
    }
    for (const [heap, bytes] of live) {
      this.peaks.set(heap, Math.max(this.peaks.get(heap) ?? 0, bytes));
    }
    let heaps = 0;
    for (const bytes of this.peaks.values()) heaps += bytes;
    return { bytes: gpu + heaps, idle };
  }

  /**
   * Lets go of idle models, the least recently used first, until `bytes`
   * have come back (only their GPU part does: see above).
   */
  makeRoom(bytes: number) {
    const idle = [...this.entries.values()]
      .filter((entry) => this.idle(entry) && this.onGpu(entry) > 0)
      .sort((a, b) => a.used - b.used);
    let freed = 0;
    for (const entry of idle) {
      if (freed >= bytes) break;
      freed += this.onGpu(entry);
      this.letGo(entry);
    }
    // Said even when nothing went: the asker counted on it.
    this.tell(true);
  }

  /** Lets go of models idle for `ms` (`IDLE_MS` unless said). */
  letGoIdle(ms = this.idleMs) {
    const before = Date.now() - ms;
    let any = false;
    for (const entry of [...this.entries.values()]) {
      if (!this.idle(entry) || entry.used > before) continue;
      this.letGo(entry);
      any = true;
    }
    if (any) this.tell();
  }

  /** Lets go of the models `which` names (removed or updated), each once its uses end. */
  drop(which: (key: string) => boolean) {
    for (const entry of [...this.entries.values()]) {
      if (which(entry.key)) this.letGo(entry);
    }
    this.tell();
  }

  private open<T>(
    key: string,
    open: (expect: (footprint: Footprint) => void) => Promise<Opened<T>>,
  ): Entry {
    const entry: Entry = {
      key,
      footprint: NOTHING,
      loading: Promise.resolve(null as never),
      opened: null,
      runs: 0,
      used: Date.now(),
      ran: 0,
      leaving: false,
    };
    entry.loading = open((footprint) => {
      entry.footprint = footprint;
      this.tell();
    }).then((opened) => {
      entry.opened = opened as Opened<unknown>;
      return entry.opened;
    });
    entry.loading.then(
      () => this.tell(),
      () => {
        // Not kept: the next use opens it again.
        if (this.entries.get(key) === entry) this.entries.delete(key);
        this.leaving.delete(entry);
        this.tell();
      },
    );
    this.entries.set(key, entry);
    return entry;
  }

  private onGpu(entry: Entry): number {
    const { footprint } = entry;
    return (
      footprint.onGpu +
      (footprint.runsOn === 'gpu' ? RUN_COPIES * entry.ran : 0)
    );
  }

  private idle(entry: Entry): boolean {
    return entry.runs === 0 && entry.opened !== null && !entry.leaving;
  }

  private letGo(entry: Entry) {
    if (this.entries.get(entry.key) === entry) this.entries.delete(entry.key);
    entry.leaving = true;
    if (entry.runs === 0) this.release(entry);
    else this.leaving.add(entry);
  }

  /** Releases a model no use holds; it counts as gone from now. */
  private release(entry: Entry) {
    this.leaving.delete(entry);
    const opened = entry.opened;
    entry.opened = null;
    if (!opened) return;
    void (async () => opened.release())().catch(() => undefined);
  }

  private tell(always = false) {
    const now = this.held();
    const said = `${now.bytes} ${now.idle}`;
    if (said === this.said && !always) return;
    this.said = said;
    this.listener?.(now);
  }

  /** Lets go of models unused for `idleMs`, checked when the soonest is due. */
  private schedule() {
    if (this.timer !== null) return;
    const idle = [...this.entries.values()].filter((entry) => this.idle(entry));
    if (!idle.length) return;
    const due = Math.min(...idle.map((entry) => entry.used)) + this.idleMs;
    this.timer = setTimeout(
      () => {
        this.timer = null;
        this.letGoIdle();
        this.schedule();
      },
      Math.max(0, due - Date.now()),
    );
  }
}

/** This worker's loaded models: ONNX Runtime's sessions and MediaPipe's tasks. */
export const loadedModels = new HeldModels();
