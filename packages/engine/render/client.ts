import type {
  FrameKey,
  OutputReport,
  StepJob,
  StepReport,
  WorkerMessage,
  WorkerRequest,
} from './protocol';

/*
 * Main-thread side of the render worker. The worker starts on first use, so
 * pages that never open a photo don't pay for it.
 */

export type RunHandlers = {
  onStep: (report: StepReport) => void;
  onOutput: (report: OutputReport) => void;
  /** What a slow layer is doing right now, e.g. loading a model. */
  onStatus?: (message: string) => void;
};

/** `stale` means a newer run for the same photo replaced this one. */
export type RunResult = 'done' | 'stale';

type Run = {
  revision: number;
  handlers: RunHandlers;
  resolve: (result: RunResult) => void;
  reject: (error: Error) => void;
};

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();
const runs = new Map<string, Run>();
const revisions = new Map<string, number>();
const sources = new Map<string, Blob>();

function fail(error: Error) {
  worker?.terminate();
  worker = null;
  for (const request of pending.values()) request.reject(error);
  pending.clear();
  for (const run of runs.values()) run.reject(error);
  runs.clear();
}

function receive({ data }: MessageEvent<WorkerMessage>) {
  if (data.type === 'reply') {
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    if (data.error !== undefined) request.reject(new Error(data.error));
    else request.resolve(data.value);
    return;
  }
  const run = runs.get(data.photoId);
  if (!run || run.revision !== data.revision) return;
  if (data.type === 'step') {
    run.handlers.onStep(data.report);
  } else if (data.type === 'status') {
    run.handlers.onStatus?.(data.message);
  } else if (data.type === 'failed') {
    runs.delete(data.photoId);
    run.reject(new Error(data.error));
  } else {
    runs.delete(data.photoId);
    run.handlers.onOutput(data.report);
    run.resolve('done');
  }
}

function connect(): Worker {
  if (worker) return worker;
  const next = new Worker(new URL('./worker.ts', import.meta.url), {
    type: 'module',
    name: 'photo-engine',
  });
  next.onmessage = receive;
  next.onerror = (event) =>
    fail(new Error(event.message || 'The photo engine stopped.'));
  worker = next;
  // A fresh worker has no pixels yet; send every open photo again.
  for (const [photoId, blob] of sources) {
    post({ type: 'source', photoId, blob });
  }
  return next;
}

function post(request: WorkerRequest) {
  connect().postMessage(request);
}

function ask<T>(request: (id: number) => WorkerRequest): Promise<T> {
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
    post(request(id));
  });
}

export const renderEngine = {
  /** Registers a photo's source file. Needed once before `run`. */
  open(photoId: string, source: Blob) {
    if (sources.get(photoId) === source) return;
    sources.set(photoId, source);
    if (worker) post({ type: 'source', photoId, blob: source });
  },

  /** Renders the steps. Reports arrive per step, then once for the output. */
  run(photoId: string, steps: StepJob[], handlers: RunHandlers) {
    const revision = (revisions.get(photoId) ?? 0) + 1;
    revisions.set(photoId, revision);
    runs.get(photoId)?.resolve('stale');
    return new Promise<RunResult>((resolve, reject) => {
      runs.set(photoId, { revision, handlers, resolve, reject });
      connect();
      post({ type: 'run', photoId, revision, steps });
    });
  },

  /** The full-size pixels of the source or a step. The caller owns (and closes) the bitmap. */
  frame: (photoId: string, key: FrameKey) =>
    ask<ImageBitmap>((id) => ({ type: 'frame', id, photoId, key })),

  /** Encodes the source or a step as a file. `quality` is 1–100. */
  export: (photoId: string, key: FrameKey, format: string, quality = 92) =>
    ask<Blob>((id) => ({ type: 'export', id, photoId, key, format, quality })),

  close(photoId: string) {
    sources.delete(photoId);
    revisions.delete(photoId);
    runs.get(photoId)?.resolve('stale');
    runs.delete(photoId);
    if (worker) post({ type: 'drop', photoId });
  },
};
