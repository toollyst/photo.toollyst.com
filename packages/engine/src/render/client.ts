import type { Deflater, DeflateStream } from '../codecs/deflate';
import type { OpenedBytes } from '../codecs/opened-file';
import type { ColorSettings } from '../color/settings';
import type { Size } from '../core/types';
import type { FileWorkerMessage } from '../file-worker/protocol';
import { readLocalFontsWith } from '../layers/text/fonts';
import type {
  FaceRuntime,
  FoundFace,
  ModelFiles,
  ModelWorkerMessage,
  ModelWorkerRequest,
} from '../model-worker/protocol';
import { type ModelAbilities, modelById } from '../models/catalog';
import type { PeopleFound } from '../selection/people';
import type { TraceSettings } from '../trace/settings';
import { AvifEncoder } from './avif-encoder';
import { type CanvasLimit, DESKTOP_CANVAS_LIMIT, fitScale } from './canvas';
import type { PdfX } from './export/pdf-file';
import { MEMORY_PERCENT, memoryBudgetOf } from './memory-budget';
import type {
  AreaJob,
  AreaReport,
  BakeReport,
  BenchEngine,
  BenchResult,
  DeviceNotice,
  EngineConfig,
  FrameKey,
  MeasuredPixels,
  MeasurePart,
  OutputReport,
  ParityResult,
  PixelBytes,
  PreviewReport,
  SeparatedInk,
  SourceInfo,
  StepFailure,
  StepJob,
  StepProgress,
  StepReport,
  StreamStep,
  SvgPage,
  TraceJob,
  WorkerMessage,
  WorkerRequest,
} from './protocol';
import { ReadFailed } from './protocol';
import { type TraceOptions, Tracer } from './tracer';
import { fileWorkerCount, WorkerPool } from './worker-pool';

/*
 * Main-thread side of the render worker, the model worker, the file
 * workers and the trace worker. Each starts on first use, so pages that
 * never open a photo or run a model don't pay for it. Models run in the
 * model worker, apart from both the window and the render worker, whose
 * layers reach it over a port of their own; the pixel files the render
 * worker writes and reads are deflated and inflated by the file workers,
 * over a port to each; Image Trace runs in the trace worker, which the
 * window holds itself so it can end a trace that is stopped (`tracer.ts`),
 * and an AVIF is encoded in the AVIF worker, held so too
 * (`avif-encoder.ts`).
 */

export type RunHandlers = {
  onStep: (report: StepReport) => void;
  /**
   * The run's output, and what it was made from (`chain`): what steps of
   * other photos reading this one key their results by, the same while
   * the photo shows the same.
   */
  onOutput: (report: OutputReport, chain: string) => void;
  /** Every step that couldn't be drawn (none, most often), once a run, before its output. */
  onUndrawn?: (failed: StepFailure[]) => void;
  /** What a slow layer is doing right now, e.g. loading a model. */
  onStatus?: (message: string) => void;
  /** How far a long layer is (a model's tiles done of all of them). */
  onProgress?: (progress: StepProgress) => void;
  /** A step's preview is ready, ahead of its full-size result. */
  onPreview?: (report: PreviewReport) => void;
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
  /** What the worker says it is doing meanwhile (`progress`). */
  progress?: (message: string) => void;
};

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();
const runs = new Map<string, Run>();
const revisions = new Map<string, number>();
const sources = new Map<string, { blob: Blob; info: Promise<SourceInfo> }>();
/** Files opened with their light past white read, and found to have some: read so whenever they are opened again (`open`). */
const withLight = new WeakSet<Blob>();
/** Assets the worker has, sent again if it starts over. */
const assets = new Map<string, Blob>();

/** What the worker's layers get their models from: the editor's model store. */
export type ModelSource = (
  item: string,
  can: ModelAbilities,
) => Promise<{ model: string; files: Uint8Array[] }>;

let modelSource: ModelSource | null = null;
/** Where MediaPipe loads from, for the models the render worker's layers ask for. */
let mediapipe: FaceRuntime | null = null;

const modelPending = new Map<number, Pending>();

/** The model worker, alone in its pool. */
const modelPool = new WorkerPool({
  size: () => 1,
  start: () => {
    const next = new Worker(
      new URL('../model-worker/worker.ts', import.meta.url),
      { type: 'module', name: 'photo-models' },
    );
    if (mediapipe) next.postMessage({ type: 'runtime', mediapipe });
    return next;
  },
  receive: (data) => receiveModels(data as ModelWorkerMessage),
  // What it was asked fails.
  lost: (error) => {
    for (const request of modelPending.values()) request.reject(error);
    modelPending.clear();
    worker?.postMessage({ type: 'models-lost' });
  },
  stopped: 'The model stopped.',
});

/** The model worker, when started. */
const models = () => modelPool.running[0] ?? null;

function postModels(
  request: ModelWorkerRequest,
  transfer: Transferable[] = [],
) {
  const started = models() !== null;
  modelPool.start()[0].postMessage(request, transfer);
  // Started for the window's own question: the render worker gets its port
  // now, as what the models hold counts in its memory budget.
  if (!started && worker) connectModelPort();
}

/**
 * Answers the model worker's `model` message from the model source: the
 * files it asked for (`ModelFiles`), the others empty.
 */
async function answerModel(
  id: number,
  item: string,
  can: ModelAbilities,
  wanted: ModelFiles,
) {
  try {
    if (!modelSource) throw new Error('Models are not available here.');
    const { model, files } = await modelSource(item, can);
    const weights =
      typeof wanted === 'number'
        ? modelById(model)?.files[wanted]?.externalData?.file
        : undefined;
    const sent = (k: number) =>
      wanted === 'all' || k === wanted || k === weights;
    // Copies, so what the source keeps stays usable here.
    const buffers = files.map((bytes, k) =>
      sent(k) ? bytes.slice().buffer : new ArrayBuffer(0),
    );
    models()?.postMessage(
      { type: 'model', id, model, files: buffers },
      buffers,
    );
  } catch (error) {
    models()?.postMessage({
      type: 'model',
      id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Where installed fonts' bytes come from: the device, through the editor's platform. */
export type FontSource = (name: string) => Promise<Blob | null>;

let fontSource: FontSource | null = null;

/** Answers the render worker's `font` message from the font source. */
async function answerFont(id: number, name: string) {
  let blob: Blob | null = null;
  try {
    blob = (await fontSource?.(name)) ?? null;
  } catch {
    blob = null;
  }
  worker?.postMessage({ type: 'font', id, blob });
}

function receiveModels(data: ModelWorkerMessage) {
  if (data.type === 'model') {
    void answerModel(data.id, data.item, data.can, data.files);
    return;
  }
  const request = modelPending.get(data.id);
  if (!request) return;
  modelPending.delete(data.id);
  if (data.error !== undefined) request.reject(new Error(data.error));
  else request.resolve(data.value);
}

/** Gives the render worker a port to the model worker, which starts now. */
function connectModelPort() {
  let port: MessagePort;
  try {
    [port] = modelPool.ports();
  } catch {
    // It didn't start: what the render worker asked fails, never waits.
    worker?.postMessage({ type: 'models-lost' });
    return;
  }
  worker?.postMessage({ type: 'model-port', port }, [port]);
}

/** Tests' holds waiting for a file worker to start holding (`holdFiles`). */
const holding: (() => void)[] = [];

/** The file workers, a few by the cores: Deflate for the pixel files. */
const filePool = new WorkerPool({
  size: () => fileWorkerCount(navigator.hardwareConcurrency),
  start: (k) =>
    new Worker(new URL('../file-worker/worker.ts', import.meta.url), {
      type: 'module',
      name: `photo-files-${k + 1}`,
    }),
  receive: (data) => {
    if ((data as FileWorkerMessage).type === 'holding') holding.shift()?.();
  },
  lost: () => worker?.postMessage({ type: 'files-lost' }),
  stopped: 'Saving the pixels stopped.',
});

/** Gives the render worker a port to each file worker, which start now. */
function connectFilePorts() {
  let ports: MessagePort[];
  try {
    ports = filePool.ports();
  } catch {
    // They didn't start: what the render worker asked fails, never waits.
    worker?.postMessage({ type: 'files-lost' });
    return;
  }
  worker?.postMessage({ type: 'file-ports', ports }, ports);
}

/** The AVIF worker: the encoder no browser has, on a thread of its own. */
const avifEncoder = new AvifEncoder(
  () =>
    new Worker(new URL('../avif-worker/worker.ts', import.meta.url), {
      type: 'module',
      name: 'photo-avif',
    }),
);

/** The trace worker: Image Trace's VTracer, on a thread of its own. */
const tracer = new Tracer(
  () =>
    new Worker(new URL('../trace-worker/worker.ts', import.meta.url), {
      type: 'module',
      name: 'photo-trace',
    }),
);

const MB = 1024 * 1024;

/** iPhones and iPads (which may say they are a Mac) cap a canvas at 16.7 MP. */
function isAppleMobile(): boolean {
  const agent = navigator.userAgent;
  return (
    /iP(hone|ad|od)/.test(agent) ||
    (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)
  );
}

/** The largest canvas this browser makes. */
function deviceCanvasLimit(): CanvasLimit {
  return isAppleMobile()
    ? { pixels: 4096 * 4096, side: 8192 }
    : DESKTOP_CANVAS_LIMIT;
}

/** The size a photo is edited at here: its own, or scaled down to fit a canvas. */
export function editableSize({ width, height }: Size): Size {
  const scale = fitScale(width, height, deviceCanvasLimit());
  return scale >= 1
    ? { width, height }
    : {
        width: Math.max(1, Math.floor(width * scale)),
        height: Math.max(1, Math.floor(height * scale)),
      };
}

/** The machine as the editor's platform tells it (`provideMachine`). */
export type EngineMachine = {
  /** Bytes of RAM; null when the device can't tell. */
  memory: number | null;
  /** The share of it the engine keeps (a setting, 70 % by default). */
  percent: number;
  /** The app's folder for the disk's scratch, and the bytes it may fill. */
  scratch: { folder: FileSystemDirectoryHandle; room: number } | null;
};

let machine: EngineMachine = {
  memory: null,
  percent: MEMORY_PERCENT,
  scratch: null,
};

/** A guess when the device says nothing: phones have far less than desktops. */
function guessedMemory(): number {
  const phone = isAppleMobile() || /Android|Mobi/.test(navigator.userAgent);
  return (phone ? 2 : 8) * 1024 * MB;
}

const deviceConfig = (): EngineConfig => ({
  canvas: deviceCanvasLimit(),
  memory: memoryBudgetOf(machine.memory ?? guessedMemory(), machine.percent),
  scratch: machine.scratch?.room ? machine.scratch : null,
});

/**
 * What the engine tells the window besides answers: a notice for the
 * person (`notice`: it runs on the software adapter, slower), and that
 * the frames it gave may be asked for again (`lost`: the GPU device was
 * lost and is back).
 */
export type EngineEvents = {
  notice?: (notice: DeviceNotice) => void;
  lost?: () => void;
};

const listeners = new Set<EngineEvents>();
/** Notices told so far, for a listener that comes later. */
const told: DeviceNotice[] = [];

function fail(error: Error) {
  worker?.terminate();
  worker = null;
  for (const request of pending.values()) request.reject(error);
  pending.clear();
  for (const run of runs.values()) run.reject(error);
  runs.clear();
}

function receive({ data }: MessageEvent<WorkerMessage>) {
  if (data.type === 'font') {
    void answerFont(data.id, data.name);
    return;
  }
  if (data.type === 'avif') {
    const { id, job } = data;
    avifEncoder.encode(id, job, ({ file, error }) =>
      worker?.postMessage(
        { type: 'avif', id, file, error },
        file ? [file.buffer] : [],
      ),
    );
    return;
  }
  if (data.type === 'avif-stop') {
    avifEncoder.stop(data.id);
    return;
  }
  if (data.type === 'model-port') {
    connectModelPort();
    return;
  }
  if (data.type === 'file-ports') {
    connectFilePorts();
    return;
  }
  if (data.type === 'progress') {
    pending.get(data.id)?.progress?.(data.message);
    return;
  }
  if (data.type === 'notice') {
    told.push(data.notice);
    for (const each of listeners) each.notice?.(data.notice);
    return;
  }
  if (data.type === 'device-lost') {
    for (const each of listeners) each.lost?.();
    return;
  }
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
    if (data.message !== undefined) run.handlers.onStatus?.(data.message);
    if (data.progress) run.handlers.onProgress?.(data.progress);
  } else if (data.type === 'undrawn') {
    run.handlers.onUndrawn?.(data.failed);
  } else if (data.type === 'preview') {
    run.handlers.onPreview?.(data.report);
  } else if (data.type === 'failed') {
    runs.delete(data.photoId);
    run.reject(
      data.read ? new ReadFailed(data.read, data.error) : new Error(data.error),
    );
  } else {
    runs.delete(data.photoId);
    run.handlers.onOutput(data.report, data.chain);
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
  next.postMessage({ type: 'config', config: deviceConfig() });
  // A fresh worker has no pixels yet; send every open photo again.
  for (const [photoId, { blob }] of sources) {
    const hdr = withLight.has(blob) ? { hdr: true } : {};
    post({ type: 'open', photoId, blob, ...hdr });
  }
  for (const [assetId, blob] of assets) {
    post({ type: 'asset', assetId, blob });
  }
  return next;
}

function post(request: WorkerRequest, transfer: Transferable[] = []) {
  connect().postMessage(request, transfer);
}

function ask<T>(
  request: (id: number) => WorkerRequest,
  transfer: Transferable[] = [],
  progress?: (message: string) => void,
): Promise<T> {
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, {
      resolve: resolve as (value: unknown) => void,
      reject,
      progress,
    });
    post(request(id), transfer);
  });
}

/** Each stream's key (`deflate-stream`). */
let streaming = 0;

/** A zlib stream made on a file worker, for `renderEngine.deflater`. */
function openStream(): DeflateStream {
  const key = ++streaming;
  const step = (step: StreamStep) =>
    ask<Uint8Array>(
      (id) => ({ type: 'deflate-stream', id, key, step }),
      step.do === 'push' ? [step.bytes.buffer] : [],
    );
  // In order: the render worker has it open before the first bytes come.
  const opened = step({ do: 'open' });
  opened.catch(() => {});
  return {
    async push(bytes) {
      await opened;
      const own =
        bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
          ? (bytes as Uint8Array<ArrayBuffer>)
          : bytes.slice();
      return step({ do: 'push', bytes: own });
    },
    async finish() {
      await opened;
      return step({ do: 'finish' });
    },
    abort() {
      step({ do: 'abort' }).catch(() => {});
    },
  };
}

export const renderEngine = {
  /**
   * Hears what the engine tells besides answers (`EngineEvents`); notices
   * told before are heard at once. Returns how to stop hearing.
   */
  listen(events: EngineEvents): () => void {
    listeners.add(events);
    for (const notice of told) events.notice?.(notice);
    return () => listeners.delete(events);
  },

  /**
   * Where the worker's layers get models' files (set once by the editor),
   * and where MediaPipe loads from for the models it runs.
   */
  provideModels(source: ModelSource, runtime?: FaceRuntime) {
    modelSource = source;
    if (runtime) {
      mediapipe = runtime;
      models()?.postMessage({ type: 'runtime', mediapipe: runtime });
    }
  },

  /**
   * The people in a picture (handed over: the caller no longer has it), as
   * the people model and the face model find them in the model worker
   * (`PeopleFound`; `splitPeople` tells them apart).
   */
  /**
   * Where text in an installed font (`l:<name>`) gets its bytes, on this
   * thread and the worker's (set once by the editor from its platform).
   */
  provideFonts(source: FontSource | null) {
    fontSource = source;
    readLocalFontsWith(source);
  },

  /**
   * The machine's memory, the share of it the engine keeps, and the disk's
   * scratch (set by the editor from its platform): the worker's one memory
   * budget, and where pixels past it go.
   */
  provideMachine(next: EngineMachine) {
    machine = next;
    worker?.postMessage({ type: 'config', config: deviceConfig() });
  },

  findPeople(image: ImageBitmap): Promise<PeopleFound> {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      modelPending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      postModels({ type: 'people', id, image }, [image]);
    });
  },

  /** How long one layer takes on a made-up picture of this size (the speed budget's bench). */
  bench(
    kind: string,
    width: number,
    height: number,
    runs: number,
    engine: BenchEngine = 'canvas',
  ): Promise<BenchResult> {
    return ask((id) => ({
      type: 'bench',
      id,
      kind,
      width,
      height,
      runs,
      engine,
    }));
  },

  /** How far one layer's GPU result is from its 8-bit one (G3). */
  parity(kind: string, width: number, height: number): Promise<ParityResult> {
    return ask((id) => ({ type: 'parity', id, kind, width, height }));
  },

  /** How far a GPU part (blend, blur) is from the 8-bit one, case by case (G3). */
  parityPart(
    part: string,
    width: number,
    height: number,
  ): Promise<Record<string, number>> {
    return ask((id) => ({ type: 'parity-part', id, part, width, height }));
  },

  /**
   * For tests: runs a release gate's hook in the render worker by name
   * (`bench-gates.ts`: G3's goldens, the pipeline against the GPU layer,
   * G8's device loss) with its input; what it gives back.
   */
  gate(name: string, input: unknown = null): Promise<unknown> {
    return ask((id) => ({ type: 'gate', id, gate: name, input }));
  },

  /**
   * For tests: the next band each file worker deflates first holds its
   * thread `ms`, as a slow Deflate would. Resolves when one starts holding.
   */
  holdFiles(ms: number): Promise<void> {
    return new Promise((resolve) => {
      holding.push(resolve);
      for (const files of filePool.start()) {
        files.postMessage({ type: 'hold', ms });
      }
    });
  },

  /**
   * For tests: the next trace holds the trace worker's thread `ms` first,
   * as a trace of minutes does. Resolves when it starts holding.
   */
  holdTrace(ms: number): Promise<void> {
    return tracer.hold(ms);
  },

  /**
   * For tests: the next merge at full size waits before its first piece
   * till `releaseMerge`. Resolves once one waits there.
   */
  holdMerge(): Promise<void> {
    return ask<void>((id) => ({ type: 'hold-merge', id }));
  },

  /** For tests: lets a merge held by `holdMerge` go on. */
  releaseMerge() {
    worker?.postMessage({ type: 'release-merge' });
  },

  /** For tests: how many merges were made a band at a time, past the memory budget. */
  bandedMerges(): Promise<number> {
    return ask<number>((id) => ({ type: 'banded-merges', id }));
  },

  /** The item's model was removed or updated: the workers let their copies go. */
  forgetModel(item: string) {
    worker?.postMessage({ type: 'forget-model', item });
    models()?.postMessage({ type: 'forget-model', item });
  },

  /**
   * The faces in a picture (handed over: the caller no longer has it), each
   * face's kept points, found in the model worker by MediaPipe loaded from
   * `runtime`.
   */
  findFaces(image: ImageBitmap, runtime: FaceRuntime): Promise<number[][]> {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      modelPending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      postModels({ type: 'faces', id, image, runtime }, [image]);
    });
  },

  /**
   * The bodies in a picture (handed over: the caller no longer has it),
   * each body's 33 points, found in the model worker by MediaPipe loaded
   * from `runtime`.
   */
  findBodies(image: ImageBitmap, runtime: FaceRuntime): Promise<number[][]> {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      modelPending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      postModels({ type: 'bodies', id, image, runtime }, [image]);
    });
  },

  /**
   * Who is in a picture (handed over: the caller no longer has it): each
   * face's box and vector, found in the model worker (faces by MediaPipe
   * loaded from `runtime`, vectors by the `identity` model).
   */
  findIdentities(
    image: ImageBitmap,
    runtime: FaceRuntime,
  ): Promise<FoundFace[]> {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      modelPending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      postModels({ type: 'identities', id, image, runtime }, [image]);
    });
  },

  /**
   * Registers a photo's source file; needed before `run`. The worker decodes
   * it once, off the main thread, and resolves with its size and thumbnail.
   * Opening the same file again resolves with the same info. `bits`: a
   * sample of the file the photo came from (`Photo.sourceBits`), what an
   * output's Auto depth writes. `from`: another open photo whose last
   * result is the source as the engine has it, in floats (`source` that
   * result's file): the layers that make a file from a finished picture
   * (Export, a smaller copy) lose nothing its file cut; its bits too.
   * `hdr`: read the light past white the file has (a gain map's, a float
   * file's); the info says whether it had some (`hdr`), and this file is
   * read so from then on, whoever opens it. Without it a file is read as
   * its front picture, its light cut at white, as before E-09.
   */
  open(
    photoId: string,
    source: Blob,
    bits?: number,
    from?: string,
    hdr = withLight.has(source),
  ): Promise<SourceInfo> {
    const known = sources.get(photoId);
    if (known?.blob === source && !from) return known.info;
    const info = ask<SourceInfo>((id) => ({
      type: 'open',
      id,
      photoId,
      blob: source,
      ...(bits && bits > 8 ? { bits } : {}),
      ...(from ? { from } : {}),
      ...(hdr ? { hdr } : {}),
    }));
    const entry = { blob: source, info };
    sources.set(photoId, entry);
    info.then(
      // Scaled down: the photo's file is now the smaller one.
      ({ file, hdr: found }) => {
        if (file) entry.blob = file;
        else if (hdr && found) withLight.add(source);
      },
      // Callers that only register the file don't wait; a later open retries.
      () => {
        if (sources.get(photoId) === entry) sources.delete(photoId);
      },
    );
    return info;
  },

  /**
   * Renders the steps. Large photos report previews first; then reports
   * arrive per step, then once for the output. `settle` is how long to wait
   * after the previews before the full-size pass, e.g. while a slider moves.
   * `preview: false` skips the previews: a run only for its file.
   * `keep`: its result stays till the photo closes, for what is read of it
   * next.
   */
  run(
    photoId: string,
    steps: StepJob[],
    handlers: RunHandlers,
    {
      settle = 0,
      preview = true,
      keep = false,
    }: { settle?: number; preview?: boolean; keep?: boolean } = {},
  ) {
    const revision = (revisions.get(photoId) ?? 0) + 1;
    revisions.set(photoId, revision);
    runs.get(photoId)?.resolve('stale');
    return new Promise<RunResult>((resolve, reject) => {
      runs.set(photoId, { revision, handlers, resolve, reject });
      connect();
      post({ type: 'run', photoId, revision, steps, settle, preview, keep });
    });
  },

  /**
   * The pixels of the source or a step, scaled down to `maxSide` on the long
   * side when given (e.g. for the screen). With `preview`, a step whose
   * full-size result is pending gives its preview. With `hdr`, an HDR
   * photo's comes in half floats with its light past white, for a
   * `bitmaprenderer` canvas. The caller owns (and closes) the bitmap.
   */
  frame: (
    photoId: string,
    key: FrameKey,
    {
      maxSide,
      preview,
      hdr,
    }: { maxSide?: number; preview?: boolean; hdr?: boolean } = {},
  ) =>
    ask<ImageBitmap>((id) => ({
      type: 'frame',
      id,
      photoId,
      key,
      maxSide,
      preview,
      hdr,
    })),

  /** Encodes the source or a step as a file. `quality` is 1–100. */
  export: (photoId: string, key: FrameKey, format: string, quality = 92) =>
    ask<Blob>((id) => ({ type: 'export', id, photoId, key, format, quality })),

  /**
   * The photo's last run as SVG, after the run finishes: its vector layers
   * on top as vectors, the rest as pictures. One file, or one per
   * artboard.
   */
  svg: (photoId: string) =>
    ask<SvgPage[]>((id) => ({ type: 'svg', id, photoId })),

  /**
   * The photo's last run as a vector PDF, after the run finishes: what the
   * SVG file keeps as vectors, as vectors. One page the size of the photo,
   * or a page per artboard; with `pdfx`, PDF/X-4 for that press. At the
   * document's resolution (`ppi`) when it has one, as it prints.
   */
  vectorPdf: (photoId: string, pdfx?: PdfX, ppi?: number) =>
    ask<Blob>((id) => ({ type: 'vector-pdf', id, photoId, pdfx, ppi })),

  /**
   * Gives the worker an asset (kept pixels) the layers draw by id, or
   * forgets it (`null`). An id always means the same pixels.
   */
  asset(assetId: string, blob: Blob | null) {
    if (blob) {
      if (assets.get(assetId) === blob) return;
      assets.set(assetId, blob);
    } else {
      if (!assets.has(assetId)) return;
      assets.delete(assetId);
    }
    // A worker that starts later gets every asset as it starts.
    if (worker) post({ type: 'asset', assetId, blob });
  },

  /**
   * Draws steps into pixels of their own, at full size: `draw` over the
   * result of `under` (the photo's steps below them), or over a clear
   * picture when `clear`. Null when they draw nothing.
   */
  bake: (
    photoId: string,
    {
      under,
      draw,
      clear,
      area,
    }: { under: StepJob[]; draw: StepJob[]; clear: boolean; area?: AreaJob },
    /** Hears the steps that couldn't be drawn: the pixels are without them. */
    onFailed?: (failed: StepFailure[]) => void,
  ) =>
    ask<{ report: BakeReport | null; failed: StepFailure[] }>((id) => ({
      type: 'bake',
      id,
      photoId,
      under,
      draw,
      clear,
      ...(area ? { area } : {}),
    })).then(({ report, failed }) => {
      if (failed.length) onFailed?.(failed);
      return report;
    }),

  /**
   * Draws an area selection as a mask over its whole picture (a float
   * TIFF, opaque where the area is), after the run in progress. Null when
   * it is empty.
   */
  area: (photoId: string, area: AreaJob) =>
    ask<AreaReport | null>((id) => ({ type: 'area', id, photoId, area })),

  /**
   * A float TIFF's straight RGBA bytes, read by the file workers (a mask's
   * one sample as its alpha): the window never inflates one (RT-143).
   */
  readPixelFile: (file: Blob) =>
    ask<PixelBytes>((id) => ({ type: 'read-pixel-file', id, file })),

  /**
   * Bytes as a float TIFF, written by the file workers: RGBA, or one a
   * pixel (`samples` 1, a mask's alpha). The bytes are handed over (the
   * caller's buffer is emptied): the window never deflates (RT-143).
   */
  writePixelFile: (picture: {
    width: number;
    height: number;
    data: Uint8ClampedArray<ArrayBuffer>;
    samples?: 1 | 4;
  }) => {
    const { width, height, data, samples = 4 } = picture;
    return ask<Blob>(
      (id) => ({
        type: 'write-pixel-file',
        id,
        width,
        height,
        samples,
        data,
      }),
      [data.buffer],
    );
  },

  /**
   * Floats read at their own depth (a Photoshop file's 16- or 32-bit
   * layer) as a float TIFF, written by the file workers: one a pixel as
   * they are (a mask), or RGBA brought from `profile` (and `linear` light)
   * into the working space, nothing rounded or cut, as the app keeps its
   * pixels. Floats that are their buffer's own are handed over (the
   * caller's are emptied); others are copied first.
   */
  writeFloatFile: (picture: {
    width: number;
    height: number;
    data: Float32Array;
    samples?: 1 | 4;
    profile?: Uint8Array;
    linear?: boolean;
  }) => {
    const { width, height, samples = 4, profile, linear } = picture;
    const own =
      picture.data.byteOffset === 0 &&
      picture.data.byteLength === picture.data.buffer.byteLength
        ? (picture.data as Float32Array<ArrayBuffer>)
        : picture.data.slice();
    return ask<Blob>(
      (id) => ({
        type: 'write-float-file',
        id,
        width,
        height,
        samples,
        data: own,
        ...(profile ? { profile } : {}),
        ...(linear ? { linear } : {}),
      }),
      [own.buffer],
    );
  },

  /**
   * A Deflate stream (a ZIP's file: raw Deflate when `raw`) inflated by a
   * file worker, never past `most` bytes: null past it. The window
   * inflates none of the person's files: that takes seconds for a large
   * one, and holds the thread it runs on.
   */
  inflate: (file: Blob, options: { raw?: boolean; most?: number } = {}) =>
    ask<Blob | null>((id) => ({
      type: 'inflate',
      id,
      file,
      raw: options.raw ?? false,
      ...(options.most === undefined ? {} : { most: options.most }),
    })),

  /**
   * Bytes compressed as zlib by a file worker, the very bytes the
   * platform's CompressionStream makes (a `Deflate`). Bytes that are their
   * buffer's own are handed over (the caller's are emptied); others are
   * copied first. The window deflates none of its files.
   */
  deflate: (bytes: Uint8Array): Promise<Uint8Array> => {
    const own =
      bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
        ? (bytes as Uint8Array<ArrayBuffer>)
        : bytes.slice();
    return ask<Uint8Array>(
      (id) => ({ type: 'deflate', id, bytes: own }),
      [own.buffer],
    );
  },

  /**
   * Compresses as zlib on the file workers for an encoder in the window:
   * `deflate`, and a stream a piece at a time for bytes too large to hold
   * (a Photoshop file's channels).
   */
  deflater: {
    pack: (bytes): Promise<Uint8Array> => renderEngine.deflate(bytes),
    open: openStream,
  } as Deflater,

  /**
   * A picture file the person opens that the browser can't decode (TIFF,
   * OpenEXR, a Photoshop file's own picture), read by the render worker at
   * its own depth into the working space, its Deflate pieces inflated by
   * the file workers: nothing of it on the window. Until the 32-bit engine
   * (docs/high-bit-pipeline.md, P7) it comes as straight RGBA bytes, with
   * the bits a sample the file had.
   */
  decodePicture: (file: Blob) =>
    ask<OpenedBytes>((id) => ({ type: 'decode-picture', id, file })),

  /**
   * The photo's last result measured for an agent (`sample`, `check`):
   * each part as floats, the values past white and outside sRGB as the
   * engine has them, read after the run in progress.
   */
  measure: (photoId: string, parts: MeasurePart[]) =>
    ask<MeasuredPixels>((id) => ({ type: 'measure', id, photoId, parts })),

  /**
   * A picture file as the press's ink (Photoshop's Mode › CMYK, what a
   * CMYK TIFF and a PDF/X-1a hold): read at its own depth by the render
   * worker and separated on the GPU in floats with `settings` (its press,
   * rendering intent and black point compensation), dithered to 8-bit
   * ink. `flat` lays it on white first, for a file that keeps nothing
   * see-through.
   */
  separate: (file: Blob, settings?: ColorSettings, flat = false) =>
    ask<SeparatedInk>((id) => ({
      type: 'separate',
      id,
      file,
      settings,
      flat,
    })),

  /**
   * Traces a picture (what shows, or a layer alone) into vector shapes: the
   * render worker draws it after the run in progress, the trace worker
   * traces it (one trace at a time), and the answer is the SVG file's
   * text, in the picture's own pixels. VTracer loads from the CDN the first
   * time. `status` hears what it is doing meanwhile (English: the editor
   * translates); `signal` stops it (`TraceStoppedError`), ending the trace
   * worker if the trace is in it.
   */
  trace: (
    photoId: string,
    job: TraceJob,
    settings: TraceSettings,
    options: TraceOptions = {},
  ) =>
    tracer.trace(
      () =>
        ask<PixelBytes>(
          (id) => ({ type: 'trace-picture', id, photoId, job }),
          [],
          options.status,
        ),
      settings,
      options,
    ),

  /** Ends a run's wait to settle, so it computes at full size now. */
  flush(photoId: string) {
    if (worker) post({ type: 'flush', photoId });
  },

  close(photoId: string) {
    sources.delete(photoId);
    revisions.delete(photoId);
    runs.get(photoId)?.resolve('stale');
    runs.delete(photoId);
    if (worker) post({ type: 'drop', photoId });
  },
};
