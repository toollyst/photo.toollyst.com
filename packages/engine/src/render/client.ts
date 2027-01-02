import type {
  AreaMeasured,
  EyesMade,
  EyesRequest,
  MeasureRequest,
  Question,
  Questions,
} from '../answer-worker/questions';
import type { GifPlan } from '../codecs/gif';
import type { OpenedBytes } from '../codecs/opened-file';
import type { SpotInks } from '../color/spots';
import type { Rect, Size } from '../core/types';
import type { Glance, GlanceBox } from '../file-worker/glance';
import type { FilePicture, PictureWanted } from '../file-worker/picture';
import type {
  FileWork,
  FileWorkerMessage,
  PictureAs,
} from '../file-worker/protocol';
import type { ScannedPhoto } from '../filters/scan-photos';
import type { BlemishFace, FaceBlemish } from '../layers/face/blemishes';
import type { CullReading } from '../layers/face/culling';
import type { LivePaintDrawing } from '../layers/live-paint/graph';
import { readLocalFontsWith } from '../layers/text/fonts';
import type { SmallLook } from '../looks/same';
import type { ColorsToFit, ReadLut } from '../lut-worker/protocol';
import type {
  FaceRuntime,
  FoundFace,
  ModelFiles,
  ModelWorkerMessage,
  ModelWorkerRequest,
} from '../model-worker/protocol';
import type { ModelAbilities } from '../models/catalog';
import type { Joined } from '../models/fetch';
import type { DustSpeck } from '../retouch/dust';
import type { Pixels } from '../retouch/pixels';
import type { AnswerJob, AreaAnswer } from '../selection/answers';
import type { PeopleFound } from '../selection/people';
import type { Laid } from '../selection/spread/lay';
import type { ShotsRead } from '../stack/kind';
import type { TraceSettings } from '../trace/settings';
import type { LineSet, TypeRequest } from '../type-worker/protocol';
import type { WarpWorkerMessage } from '../warp-worker/protocol';
import { askApart } from './ask-apart';
import { type CanvasLimit, DESKTOP_CANVAS_LIMIT, fitScale } from './canvas';
import type { ElsewhereKind } from './elsewhere';
import type { PdfX } from './export/pdf-file';
import { GifMaker } from './gif-maker';
import { LineSetter } from './line-set';
import { LutReader, type ReadLutOptions } from './lut-reader';
import { Selections } from './mask/selections';
import { Media } from './media';
import { MEMORY_PERCENT, memoryBudgetOf } from './memory-budget';
import { findFaces } from './models/faces';
import type { KnownAnswers, StepAnswer } from './models/kept-answer';
import { SpotsView } from './models/spots-view';
import type {
  AreaExtent,
  AreaJob,
  AreaReport,
  BakeReply,
  BakeReport,
  BenchEngine,
  BenchResult,
  CountAsk,
  CountReport,
  EngineConfig,
  FrameKey,
  HowFar,
  KnownEdge,
  MadeAs,
  MadeInfo,
  MaskBytes,
  OnPress,
  OutputReport,
  Painted,
  PaintedEdge,
  PaintJob,
  ParityResult,
  PartPicture,
  PartReport,
  PixelBytes,
  PreviewReport,
  ProofFile,
  PsdLayerBytes,
  SeenPart,
  Separated,
  SourceAsk,
  SourceFound,
  SourceInfo,
  StepFailure,
  StepJob,
  StepProgress,
  StepReport,
  SvgPage,
  TraceJob,
  WorkerMessage,
  WorkerRequest,
} from './protocol';
import type { DrawnOn } from './screen/drawn';
import { sameView } from './screen/part-pieces';
import { shortened } from './screen/steps-sent';
import { Speller } from './speller';
import { BrushPictures, LiveBrush } from './strokes/live-brush';
import { LiveBending } from './strokes/live-warp';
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
 * window holds itself so it can end a trace that is stopped (`tracer.ts`);
 * `.cube` files are read in the LUT worker, held the same way
 * (`lut-reader.ts`).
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
  /** The models' answers its steps are drawn with as they are now, all of them: kept with the photo (`pictureFile`). */
  onDrew?: (answers: StepAnswer[]) => void;
  /** What is on the screen is here in the photo's own pixels (`seen`), ahead of its full-size picture. */
  onPart?: (report: PartReport) => void;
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
  progress?: (message: string, how: HowFar) => void;
};

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();
const runs = new Map<string, Run>();
const revisions = new Map<string, number>();
/** The steps of each photo's last run, as the worker has them (`steps-sent.ts`). */
const sent = new Map<string, StepJob[]>();
const sources = new Map<string, { blob: Blob; info: Promise<SourceInfo> }>();
/** What is on the screen of each photo shown at 100 % and over (`seen`). */
const seen = new Map<string, SeenPart>();
/** Pictures models drew, given before their photo opened. */
const given = new Map<string, Record<string, Blob>>();
/** Assets the worker has, sent again if it starts over. */
const assets = new Map<string, Blob>();

/**
 * What the worker's layers get their models from, the editor's model store:
 * which model the item runs with, and the files of it asked for (null for
 * the others), as files, which the model worker reads.
 */
export type ModelSource = (
  item: string,
  can: ModelAbilities,
  wanted: ModelFiles,
) => Promise<{ model: string; files: (Blob | null)[] }>;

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

/** Answers the model worker's `model` message from the model source. */
async function answerModel(
  id: number,
  item: string,
  can: ModelAbilities,
  wanted: ModelFiles,
) {
  const answer = (rest: {
    model?: string;
    files?: (Blob | null)[];
    error?: string;
  }) => models()?.postMessage({ type: 'model', id, ...rest });
  try {
    if (!modelSource) throw new Error('Models are not available here.');
    answer(await modelSource(item, can, wanted));
  } catch (error) {
    answer({ error: error instanceof Error ? error.message : String(error) });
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

/** What the window asked of the file workers itself, by its id. */
const filing = new Map<
  number,
  {
    resolve: (value: never) => void;
    reject: (error: Error) => void;
    /** Which of the workers it was asked of. */
    on: number;
  }
>();

/** The file workers, a few by the cores: Deflate for the pixel files. */
const filePool = new WorkerPool({
  size: () => fileWorkerCount(navigator.hardwareConcurrency),
  start: (k) =>
    new Worker(new URL('../file-worker/worker.ts', import.meta.url), {
      type: 'module',
      name: `photo-files-${k + 1}`,
    }),
  receive: (data) => {
    const message = data as FileWorkerMessage;
    if (message.type === 'holding') {
      holding.shift()?.();
      return;
    }
    const asked = filing.get(message.id);
    filing.delete(message.id);
    // A look that found no picture is an answer too: null.
    const made = [
      message.joined,
      message.small,
      message.glance,
      message.picture,
      message.cull,
      message.look,
    ].find((each) => each !== undefined);
    if (made !== undefined) asked?.resolve(made as never);
    else asked?.reject(new Error(message.error));
  },
  lost: (error) => {
    for (const asked of filing.values()) asked.reject(error);
    filing.clear();
    worker?.postMessage({ type: 'files-lost' });
  },
  stopped: 'Saving the pixels stopped.',
});

/** Asks a file worker, the one asked the least, for one thing of the window's own. */
const askFiles = <Value>(
  work: (id: number) => FileWork,
  transfer: Transferable[] = [],
) =>
  new Promise<Value>((resolve, reject) => {
    const id = nextId++;
    const workers = filePool.start();
    const busy = workers.map(() => 0);
    for (const asked of filing.values()) busy[asked.on] += 1;
    const on = busy.indexOf(Math.min(...busy));
    filing.set(id, { resolve, reject, on });
    workers[on].postMessage(work(id), transfer);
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

/** The merge workers, as many: photos merged, on no photo's thread. */
const mergePool = new WorkerPool({
  size: () => fileWorkerCount(navigator.hardwareConcurrency),
  start: (k) =>
    new Worker(new URL('../merge-worker/worker.ts', import.meta.url), {
      type: 'module',
      name: `photo-merge-${k + 1}`,
    }),
  lost: () => worker?.postMessage({ type: 'merging-lost' }),
  stopped: 'Merging the photos stopped.',
});

/** Gives the render worker a port to each merge worker, started now if they are not yet. */
function connectMergePorts() {
  let ports: MessagePort[];
  try {
    ports = mergePool.ports();
  } catch {
    worker?.postMessage({ type: 'merging-lost' });
    return;
  }
  worker?.postMessage({ type: 'merge-ports', ports }, ports);
}

/** The trace worker: Image Trace, on a thread of its own. */
const tracer = new Tracer(
  () =>
    new Worker(new URL('../trace-worker/worker.ts', import.meta.url), {
      type: 'module',
      name: 'photo-trace',
    }),
);

/** The LUT worker: `.cube` files read on a thread of their own. */
const luts = new LutReader(
  () =>
    new Worker(new URL('../lut-worker/worker.ts', import.meta.url), {
      type: 'module',
      name: 'photo-luts',
    }),
);

/** The spelling worker: words looked up in dictionaries. */
const speller = new Speller(
  () =>
    new Worker(new URL('../spell-worker/worker.ts', import.meta.url), {
      type: 'module',
      name: 'photo-spelling',
    }),
);

/** The GIF worker, one a GIF. */
const gifWorker = () =>
  new Worker(new URL('../gif-worker/worker.ts', import.meta.url), {
    type: 'module',
    name: 'photo-gif',
  });

/** The media worker: video and sound files taken apart. */
const media = new Media(
  () =>
    new Worker(new URL('../media-worker/worker.ts', import.meta.url), {
      type: 'module',
      name: 'photo-media',
    }),
);

/** The answer worker, one a question (`answer-worker/questions.ts`). */
const answerWorker = (question: Question) =>
  new Worker(new URL('../answer-worker/worker.ts', import.meta.url), {
    type: 'module',
    name: `photo-${question}`,
  });

/** The type worker: a line's letters, what is behind them, and its font. */
const typeWorker = () =>
  new Worker(new URL('../type-worker/worker.ts', import.meta.url), {
    type: 'module',
    name: 'photo-type',
  });
const lineSetter = new LineSetter(typeWorker);

/** The spots worker, one a view: a photo's dust and specks in black and white. */
const spotsWorker = () =>
  new Worker(new URL('../spots-worker/worker.ts', import.meta.url), {
    type: 'module',
    name: 'photo-spots',
  });

/** The warp worker, one a stage: the photo as a hand bends it. */
const warpWorker = () =>
  new Worker(new URL('../warp-worker/worker.ts', import.meta.url), {
    type: 'module',
    name: 'photo-warp',
  });

/** The brush worker: strokes painted while a hand draws them. */
const brushWorker = (name: string) => () =>
  new Worker(new URL('../brush-worker/worker.ts', import.meta.url), {
    type: 'module',
    name,
  });
const brush = new LiveBrush(brushWorker('photo-brush'));
/** The same, for pictures of brushes. */
const brushPictures = new BrushPictures(brushWorker('photo-brush-pictures'));

/** The selection workers: the line round what is selected, and its masks. */
const selections = new Selections(
  (name) =>
    new Worker(new URL('../selection-worker/worker.ts', import.meta.url), {
      type: 'module',
      name,
    }),
  (bytes) => worker?.postMessage({ type: 'selection-held', bytes }),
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

function fail(error: Error) {
  worker?.terminate();
  worker = null;
  sent.clear();
  for (const request of pending.values()) request.reject(error);
  pending.clear();
  for (const run of runs.values()) run.reject(error);
  runs.clear();
}

/** What the window can bring when a layer draws it, by its key (`keepElsewhere`). */
const elsewhere: Record<ElsewhereKind, Map<string, Bring>> = {
  asset: new Map(),
  answer: new Map(),
};
/** Gives it to the engine; whether it could doesn't matter: what isn't there isn't drawn. */
type Bring = (key: string) => Promise<unknown>;

async function answerBring(id: number, kind: ElsewhereKind, key: string) {
  try {
    await elsewhere[kind].get(key)?.(key);
  } catch {
    // It isn't there any more.
  }
  worker?.postMessage({ type: 'brought', id });
}

function receive({ data }: MessageEvent<WorkerMessage>) {
  if (data.type === 'bring') {
    void answerBring(data.id, data.kind, data.key);
    return;
  }
  if (data.type === 'font') {
    void answerFont(data.id, data.name);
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
  if (data.type === 'merge-ports') {
    connectMergePorts();
    return;
  }
  if (data.type === 'asked') {
    hearAsked(data.photoId, data.answer);
    return;
  }
  if (data.type === 'progress') {
    pending.get(data.id)?.progress?.(data.message, data);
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
  if (!run || run.revision !== data.revision) {
    if (data.type === 'part') data.report.picture.close();
    return;
  }
  if (data.type === 'step') {
    run.handlers.onStep(data.report);
  } else if (data.type === 'status') {
    if (data.message !== undefined) run.handlers.onStatus?.(data.message);
    if (data.progress) run.handlers.onProgress?.(data.progress);
  } else if (data.type === 'undrawn') {
    run.handlers.onUndrawn?.(data.failed);
  } else if (data.type === 'preview') {
    run.handlers.onPreview?.(data.report);
  } else if (data.type === 'part') {
    run.handlers.onPart?.(data.report);
  } else if (data.type === 'drew') {
    run.handlers.onDrew?.(data.answers);
  } else if (data.type === 'failed') {
    runs.delete(data.photoId);
    run.reject(new Error(data.error));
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
    post({ type: 'open', photoId, blob });
  }
  for (const [photoId, part] of seen) {
    post({ type: 'seen', photoId, seen: part });
  }
  for (const [assetId, blob] of assets) {
    post({ type: 'asset', assetId, blob });
  }
  for (const [kind, all] of Object.entries(elsewhere)) {
    if (!all.size) continue;
    const keys = [...all.keys()];
    post({ type: 'elsewhere', kind: kind as ElsewhereKind, keys, there: true });
  }
  selections.tellHeld();
  return next;
}

function post(request: WorkerRequest, transfer: Transferable[] = []) {
  connect().postMessage(request, transfer);
}

let hearAsked: (photoId: string, answer: StepAnswer) => void = () => undefined;
let knownOf: (photoId: string) => KnownAnswers | undefined = () => undefined;

/** What a photo asked about before its first run knows of answers it had: a run brings it from then on. */
function tellKnown(photoId: string) {
  if (revisions.has(photoId)) return;
  const known = knownOf(photoId);
  if (known) post({ type: 'known', photoId, known });
}

function ask<T>(
  request: (id: number) => WorkerRequest,
  transfer: Transferable[] = [],
  progress?: (message: string, how: HowFar) => void,
): Promise<T> {
  const id = nextId++;
  const asked = request(id);
  if ('photoId' in asked) tellKnown(asked.photoId);
  return new Promise<T>((resolve, reject) => {
    pending.set(id, {
      resolve: resolve as (value: unknown) => void,
      reject,
      progress,
    });
    post(asked, transfer);
  });
}

/** How a look is asked for. */
/** What is asked of a kind of message. */
type AskOf<T extends WorkerRequest['type']> = Extract<
  WorkerRequest,
  { type: T; ask: unknown }
>['ask'];

type LookHow<T extends 'look' | 'look-part' | 'proof'> = Extract<
  WorkerRequest,
  { type: T }
>['ask'] & {
  /** Stops it: what is left of it isn't drawn, and it rejects. */
  signal?: AbortSignal;
};

/** Asks for a look, and leaves it once no one waits for it any more. */
function untilLeft<T>(
  signal: AbortSignal | undefined,
  request: (id: number) => WorkerRequest,
): Promise<T> {
  let leave = () => {};
  const asked = ask<T>((id) => {
    leave = () => post({ type: 'look-leave', id });
    return request(id);
  });
  if (signal?.aborted) leave();
  else signal?.addEventListener('abort', leave, { once: true });
  const done = () => signal?.removeEventListener('abort', leave);
  asked.then(done, done);
  return asked;
}

export const renderEngine = {
  /** The photo as a hand bends it, worked out as the hand goes on: until closed. */
  bending: (onDrawn: (message: WarpWorkerMessage) => void): LiveBending =>
    new LiveBending(warpWorker, onDrawn),
  /** Strokes painted while a hand draws them, in a worker of their own. */
  brush,
  /** Pictures of strokes, for a list of brushes. */
  brushPictures,
  /** Tells the engine how to find what an open photo knows of the models' answers it had before (`KnownAnswers`). */
  provideKnown(source: (photoId: string) => KnownAnswers | undefined) {
    knownOf = source;
  },

  /** Tells `heard` of each model's answer used for what is selected on a photo, or looked for there: of no layer (`StepAnswer.step` ''). */
  whenAsked(heard: (photoId: string, answer: StepAnswer) => void) {
    hearAsked = heard;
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

  /** For tests: the worker keeps no more than `bytes` in memory, whatever the machine has. */
  limitMemory(bytes: number) {
    post({ type: 'config', config: { ...deviceConfig(), memory: bytes } });
  },

  /**
   * For tests: the next trace holds the trace worker's thread `ms` first,
   * as a trace of minutes does. Resolves when it starts holding.
   */
  holdTrace(ms: number): Promise<void> {
    return tracer.hold(ms);
  },

  /**
   * A node's picture, as the worker has it, counted level by level and
   * where it is lost: the histogram and the clipping marks. Rejects when
   * the step hasn't been calculated yet. Close the marks when done.
   */
  count(photoId: string, asked: CountAsk): Promise<CountReport> {
    return ask((id) => ({ type: 'count', id, photoId, ask: asked }));
  },

  /**
   * The photo as other steps would make it (a LUT looked at before it is
   * put on), without running them: what the photo has stays as it is. At
   * the preview's size on a large photo, unless `full`. Rejects when a run
   * starts meanwhile, or, asked for with `keptOnly`, where a model's answer
   * it needs isn't kept (`MODEL_NOT_ASKED`). Close the picture when done.
   */
  look: (
    photoId: string,
    steps: StepJob[],
    { signal, ...how }: LookHow<'look'> = {},
  ): Promise<ImageBitmap> =>
    untilLeft(signal, (id) => ({
      type: 'look',
      id,
      photoId,
      steps,
      ask: how,
    })),

  /**
   * What is `seen` (0–1) of the picture `look` gives, in its own pixels, on
   * a large photo at 100 % and over; null where it can't be drawn alone
   * (`partReaches` says why), or `look` gives its own pixels anyway.
   * Rejects as that does. Close its picture when done.
   */
  lookPart: (
    photoId: string,
    steps: StepJob[],
    seen: Rect,
    { signal, ...how }: LookHow<'look-part'> = {},
  ): Promise<PartPicture | null> =>
    untilLeft(signal, (id) => ({
      type: 'look-part',
      id,
      photoId,
      steps,
      seen,
      ask: how,
    })),

  /**
   * Where a healing stroke copies from, by itself: the place round it that
   * fits best, or the next ones, at the photo's own size. It doesn't wait
   * for a run. Null when no place fits.
   */
  findSource: (
    photoId: string,
    asked: SourceAsk,
  ): Promise<SourceFound | null> =>
    ask((id) => ({ type: 'find-source', id, photoId, ask: asked })),

  /**
   * A `.cube` file read off the window, in the LUT worker: its table's id,
   * title and small table, the whole table too when asked. One at a time,
   * `first` before the others that wait; `signal` stops it.
   */
  readLut: (file: Blob, options?: ReadLutOptions): Promise<ReadLut> =>
    luts.read(file, options),

  /** What was done to `colorPicture`'s colors as a `.cube` file, worked out in the LUT worker. */
  fitLut: (colors: ColorsToFit): Promise<Blob> => luts.fit(colors),

  /** Words looked up in a language's dictionary, and what a wrong one might be, in the spelling worker. */
  spelling: speller,

  /**
   * How far a picture leans, by its clearest lines, or the perspective that
   * straightens it, looked for in a worker of its own. It is handed over: the
   * worker closes it.
   */
  lines: <Want extends 'lean' | 'gathered'>(
    picture: ImageBitmap,
    want: Want,
  ): Promise<Questions[Want]['answer']> =>
    askApart(answerWorker, want, picture),

  /** A RAW's camera data made small, its long side at most `side`, in a worker of its own. */
  smallRaw: (linear: Blob, side: number): Promise<Blob> =>
    askApart(answerWorker, 'smallRaw', { linear, side }),

  /** A small one as camera data again, as large as its RAW. */
  largeRaw: (small: Blob): Promise<Blob> =>
    askApart(answerWorker, 'largeRaw', small),

  /** The photos on a scan, in its pixels, looked for in a worker of its own. It is handed over: the worker closes it. */
  scannedPhotos: (
    picture: ImageBitmap,
    signal?: AbortSignal,
  ): Promise<ScannedPhoto[]> =>
    askApart(answerWorker, 'scanned', picture, signal),

  /** A selection's numbers and those of each place it is in, worked out in a worker of its own. What it is given is handed over. */
  measure: (request: MeasureRequest): Promise<AreaMeasured> =>
    askApart(answerWorker, 'measure', request),

  /** Has the faces of a Live Paint's lines at hand, worked out in a worker of its own: `livePaintLayout` of it is then no wait. */
  faces: (drawing: LivePaintDrawing, signal?: AbortSignal): Promise<void> =>
    findFaces(answerWorker, drawing, signal),

  /** A line of text in a picture taken apart (`TypeRequest`): its letters, what is behind them, and the fonts it may be set in. */
  lineSet: (request: TypeRequest): Promise<LineSet | null> =>
    lineSetter.set(request),

  /** The marks on the skin of some faces, however faint, worked out in a worker of its own. The faces' pixels are handed over. */
  blemishes: (faces: readonly BlemishFace[]): Promise<FaceBlemish[]> =>
    askApart(answerWorker, 'blemishes', faces),

  /** The dust of the sensor in a picture, however faint, worked out in a worker of its own. The picture's pixels are handed over. */
  dust: (picture: Pixels): Promise<DustSpeck[]> =>
    askApart(answerWorker, 'dust', picture),

  /** The open eyes of one picture made ready for a face of another (`EyesRequest`), in a worker of its own. Both pictures' pixels are handed over. */
  openEyes: (request: EyesRequest): Promise<EyesMade> =>
    askApart(answerWorker, 'eyes', request),

  /** The view of a photo's dust and specks while it is on (`SpotsView`): `shown` has each as it is there. */
  spotsView: (shown: (view: ImageBitmap) => void) =>
    new SpotsView(spotsWorker, shown),

  /**
   * A download's parts (handed over: the caller's are emptied) made one
   * file by a file worker, its SHA-256 told: a model of 176 MB would hold
   * the window for a third of a second.
   */
  joinParts: (parts: Uint8Array[]) =>
    askFiles<Joined>(
      (id) => ({ type: 'join', id, parts }),
      parts.map(({ buffer }) => buffer as ArrayBuffer),
    ),

  /**
   * A picture file made `width` × `height` by a file worker (a WebP where
   * the browser encodes it, else a PNG; or `as` another file): one of
   * 24 MP would hold the window for over 50 ms.
   */
  smallPicture: (file: Blob, width: number, height: number, as?: PictureAs) =>
    askFiles<Blob>((id) => ({ type: 'small', id, file, width, height, as })),

  /**
   * What a picture file looks like without opening it (`glanceAt`): made
   * to fit `box` by a file worker, several at once, from the picture the
   * camera put in it when it is a camera RAW (`raw`). Null when nothing in
   * it is a picture the browser draws.
   */
  glance: (file: Blob, box: GlanceBox, raw = false) =>
    askFiles<Glance | null>((id) => ({ type: 'glance', id, file, box, raw })),

  /**
   * A picture file for the screen, without opening it as a photo
   * (`filePicture`): made to fit a box, or its own pixels, all or a part,
   * by a file worker. The caller owns the bitmap. Null as `glance`'s.
   */
  picture: (file: Blob, want: PictureWanted, raw = false) =>
    askFiles<FilePicture | null>((id) => ({
      type: 'picture',
      id,
      file,
      raw,
      want,
    })),

  /**
   * What assisted culling reads in a picture (handed over) with these
   * faces (`findFaces`' points), by a file worker.
   */
  cullReading: (
    picture: ImageBitmap,
    faces: readonly (readonly number[])[],
  ): Promise<CullReading> =>
    askFiles<CullReading>(
      (id) => ({ type: 'cull', id, picture, faces }),
      [picture],
    ),

  /**
   * A picture (handed over) read to be compared with others, by a file
   * worker (`smallLook`); the photo it is of is `longest` pixels long.
   */
  smallLook: (picture: ImageBitmap, longest?: number): Promise<SmallLook> =>
    askFiles<SmallLook>(
      (id) => ({ type: 'look', id, picture, longest }),
      [picture],
    ),

  /** How many files `glance` looks at at once. */
  glancesAtOnce: () => fileWorkerCount(navigator.hardwareConcurrency),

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
   * What pictures show (handed over: the caller no longer has them), by the
   * `looks` model in the model worker: `LOOK_NUMBERS` whole numbers each,
   * one picture's after another's, to compare with words (`closeness`).
   */
  lookAt(images: ImageBitmap[]): Promise<Int8Array> {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      modelPending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      postModels({ type: 'looks', id, images }, images);
    });
  },

  /** What words say, in any language, as the same numbers. */
  readWords(words: string): Promise<Float32Array> {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      modelPending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      postModels({ type: 'words', id, words });
    });
  },

  /**
   * Registers a photo's source file; needed before `run`. The worker decodes
   * it once, off the main thread, and resolves with its size and thumbnail.
   * Opening the same file again resolves with the same info.
   */
  open(photoId: string, source: Blob): Promise<SourceInfo> {
    const known = sources.get(photoId);
    if (known?.blob === source) return known.info;
    const info = ask<SourceInfo>((id) => ({
      type: 'open',
      id,
      photoId,
      blob: source,
    }));
    const entry = { blob: source, info };
    sources.set(photoId, entry);
    const part = seen.get(photoId);
    if (part) post({ type: 'seen', photoId, seen: part });
    const files = given.get(photoId);
    given.delete(photoId);
    if (files) post({ type: 'give-pictures', photoId, files });
    info.then(
      // Scaled down: the photo's file is now the smaller one.
      ({ file }) => {
        if (file) entry.blob = file;
      },
      // Callers that only register the file don't wait; a later open retries.
      () => {
        if (sources.get(photoId) === entry) sources.delete(photoId);
      },
    );
    return info;
  },

  /**
   * Opens a photo made of another's finished pixels, as `steps` leave them:
   * what is run on it is made of those, with no file between. The steps
   * that couldn't be drawn are told. It closes as any other, and before the
   * other does; closed while it is made, it stops. `onFar` hears how far it
   * is.
   */
  openMade: (
    photoId: string,
    from: string,
    steps: StepJob[],
    known?: KnownAnswers,
    how?: MadeAs,
    onFar?: (how: HowFar) => void,
  ) =>
    ask<MadeInfo>(
      (id) => ({
        type: 'open-made',
        id,
        photoId,
        from,
        steps,
        ...(known ? { known } : {}),
        ...(how ? { how } : {}),
      }),
      [],
      onFar && ((_, how) => onFar(how)),
    ),

  /**
   * What open photos (`ids`, in the order they were taken) were taken for:
   * a panorama, a bracket, a focus stack, or one place again and again; and
   * how light each is.
   * `stops`: how much light each was given, when its file says.
   */
  readShots: (ids: string[], stops: (number | null)[]) =>
    ask<ShotsRead>((id) => ({ type: 'read-shots', id, ids, stops })),

  /**
   * Renders the steps. Large photos report previews first; then reports
   * arrive per step, then once for the output. `settle` is how long to wait
   * after the previews before the full-size pass, e.g. while a slider moves.
   * `preview: false` skips the previews: a run only for its file. `pieces`:
   * only the files it is cut in, not the whole. `known`: the answers models
   * gave for the steps before.
   */
  run(
    photoId: string,
    steps: StepJob[],
    handlers: RunHandlers,
    {
      settle = 0,
      preview = true,
      pieces,
      known,
    }: {
      settle?: number;
      preview?: boolean;
      pieces?: boolean;
      known?: KnownAnswers;
    } = {},
  ) {
    const revision = (revisions.get(photoId) ?? 0) + 1;
    revisions.set(photoId, revision);
    runs.get(photoId)?.resolve('stale');
    return new Promise<RunResult>((resolve, reject) => {
      runs.set(photoId, { revision, handlers, resolve, reject });
      connect();
      post({
        type: 'run',
        photoId,
        revision,
        steps: shortened(steps, sent.get(photoId)),
        settle,
        preview,
        pieces,
        known,
      });
      sent.set(photoId, steps);
    });
  },

  /**
   * The pixels of the source or a step, scaled down to `maxSide` on the long
   * side when given (e.g. for the screen). With `preview`, a step whose
   * full-size result is pending gives its preview. `part`: only that, as
   * shares of its size. The caller owns (and closes) the bitmap.
   */
  frame: (
    photoId: string,
    key: FrameKey,
    {
      maxSide,
      preview,
      part,
      through,
    }: {
      maxSide?: number;
      preview?: boolean;
      part?: Rect;
      /** Seen through a color view (`colorViewAsset`), given before with `asset`. */
      through?: string;
    } = {},
  ) =>
    ask<ImageBitmap>((id) => ({
      type: 'frame',
      id,
      photoId,
      key,
      maxSide,
      preview,
      part,
      through,
    })),

  /**
   * What the source's or a step's picture comes to on paper, by the
   * settings of a color view given before with `asset`: on a copy
   * `maxSide` large, and where it changes as a selection's pixels when
   * `mask` is asked.
   */
  press: (
    photoId: string,
    key: FrameKey,
    asked: { view: string; limit: number; maxSide?: number; mask?: boolean },
  ) => ask<OnPress>((id) => ({ type: 'press', id, photoId, key, ...asked })),

  /** The ink of colors (0–255 channels), % of each, by a color view given before; null each for an RGB printer. */
  inks: (view: string, colors: number[][]) =>
    ask<(number[] | null)[]>((id) => ({ type: 'inks', id, view, colors })),

  /** The ink at a place (0–1) of the source's or a step's picture, preview or not; null where there is none. */
  inkAt: (
    photoId: string,
    key: FrameKey,
    view: string,
    at: { x: number; y: number },
  ) =>
    ask<number[] | null>((id) => ({
      type: 'ink-at',
      id,
      photoId,
      key,
      view,
      at,
    })),

  /**
   * The photo's plates with inks of its own, kept in the worker as `key`
   * until `leaveProof`: `steps` with those marked. Made as `look` makes a
   * picture, and rejects as that does; its size.
   */
  proof: (
    key: string,
    photoId: string,
    steps: StepJob[],
    spots: SpotInks,
    { signal, ...how }: LookHow<'proof'> = {},
  ): Promise<Size> =>
    untilLeft(signal, (id) => ({
      type: 'proof',
      id,
      photoId,
      key,
      steps,
      spots,
      ask: how,
    })),

  /** A print as it looks; close the picture when done. */
  showProof: (key: string, asked: AskOf<'proof-show'>) =>
    ask<ImageBitmap>((id) => ({ type: 'proof-show', id, key, ask: asked })),

  /** What a print comes to. */
  readProof: (key: string, asked: AskOf<'proof-read'>) =>
    ask<OnPress>((id) => ({ type: 'proof-read', id, key, ask: asked })),

  /** The inks at a place (0–1) of a print, %: the press's four, then its own. */
  proofAt: (key: string, view: string, at: { x: number; y: number }) =>
    ask<number[] | null>((id) => ({ type: 'proof-at', id, key, view, at })),

  /** A print for a file, as large as `size` says. */
  proofFile: (key: string, size?: Size) =>
    ask<ProofFile>((id) => ({ type: 'proof-file', id, key, size })),

  /** No one needs a print any more. */
  leaveProof: (key: string) => post({ type: 'proof-leave', key }),

  /** A finished picture's file as the ink of a color view's press; `flat` lays it on white first. */
  separate: (view: string, picture: Blob, flat = false) =>
    ask<Separated>((id) => ({ type: 'separate', id, view, picture, flat })),

  /** The box round all that is drawn on the source or a step (null: nothing is), and its size. */
  drawn: (photoId: string, key: FrameKey) =>
    ask<DrawnOn>((id) => ({ type: 'drawn', id, photoId, key })),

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
   * document's resolution (`ppi`) when it has one, as it prints. What is
   * drawn in colors that stand for `inks` is on their plates.
   */
  vectorPdf: (
    photoId: string,
    pdfx?: PdfX,
    ppi?: number,
    inks?: SpotInks,
    trap?: number,
  ) =>
    ask<Blob>((id) => ({
      type: 'vector-pdf',
      id,
      photoId,
      pdfx,
      ppi,
      inks,
      trap,
    })),

  /**
   * Gives the worker an asset (kept pixels) the layers draw by id, or
   * forgets it (`null`). An id always means the same pixels. `held`: what the
   * worker holds them by, when it drew them just now (`AreaReport`).
   */
  asset(assetId: string, blob: Blob | null, held?: number) {
    if (blob) {
      if (assets.get(assetId) === blob) return;
      assets.set(assetId, blob);
    } else {
      if (!assets.has(assetId)) return;
      assets.delete(assetId);
    }
    // A worker that starts later gets every asset as it starts.
    if (worker) post({ type: 'asset', assetId, blob, held });
  },

  /**
   * Names pixels or models' answers the device has, too many to give with
   * their photo (what only its history draws): `bring` gives one (`asset`,
   * `givePictures`) when a layer asks for it. Null: they are there no more.
   */
  keepElsewhere(
    kind: ElsewhereKind,
    keys: readonly string[],
    bring: Bring | null,
  ) {
    if (!keys.length) return;
    for (const key of keys) {
      if (bring) elsewhere[kind].set(key, bring);
      else elsewhere[kind].delete(key);
    }
    if (worker) post({ type: 'elsewhere', kind, keys, there: !!bring });
  },

  /**
   * Draws steps into pixels of their own, at full size: `draw` over the
   * result of `under` (the photo's steps below them), or over a clear
   * picture when `clear`. Null when they draw nothing. With `known` it is a
   * moment the photo was at, drawn without asking a model
   * (`MODEL_NOT_ASKED`).
   */
  bake: (
    photoId: string,
    {
      under,
      draw,
      clear,
      area,
      known,
      over,
    }: {
      under: StepJob[];
      draw: StepJob[];
      clear: boolean;
      area?: AreaJob;
      /** What of models' answers the photo keeps is known for these steps: none is asked again. */
      known?: KnownAnswers;
      /** How its blends mix over these, or over `under` when there are none, is in its colors. */
      over?: StepJob[];
    },
    /** Hears the steps that couldn't be drawn: the pixels are without them. */
    onFailed?: (failed: StepFailure[]) => void,
  ): Promise<(BakeReport & Pick<BakeReply, 'smoothed'>) | null> =>
    ask<BakeReply>((id) => ({
      type: 'bake',
      id,
      photoId,
      under,
      draw,
      clear,
      ...(area ? { area } : {}),
      ...(known ? { known } : {}),
      ...(over ? { over } : {}),
    })).then(({ report, failed, smoothed }) => {
      if (failed.length) onFailed?.(failed);
      return report && { ...report, ...(smoothed ? { smoothed } : {}) };
    }),

  /**
   * The pictures a layer's style is made of, each at full size as it is laid
   * before the layer's edge cuts it, from the lowest: `of` is the layer's own
   * step, which `draw` draws alone on a clear picture.
   */
  bakeEffects: (
    photoId: string,
    { under, draw }: Pick<PaintJob, 'under' | 'draw'>,
    of: string,
    onFailed?: (failed: StepFailure[]) => void,
  ): Promise<NonNullable<BakeReply['effects']>> =>
    ask<BakeReply>((id) => ({
      type: 'bake',
      id,
      photoId,
      under,
      draw,
      clear: true,
      effects: of,
    })).then(({ failed, effects }) => {
      if (failed.length) onFailed?.(failed);
      return effects ?? [];
    }),

  /**
   * `bake`'s pixels as a picture, no file made of them: for what is only
   * seen, or goes in a video. `to`: how large the whole picture is wanted.
   * The caller closes it.
   */
  paint: (
    photoId: string,
    { under, draw, clear }: PaintJob,
    to?: Size,
  ): Promise<Painted | null> =>
    ask<Painted | null>((id) => ({
      type: 'paint',
      id,
      photoId,
      under,
      draw,
      clear,
      ...(to ? { to } : {}),
    })),

  /**
   * Draws an area selection as a mask over its whole picture (a float
   * TIFF, opaque where the area is), after the run in progress. Null when
   * it is empty. `keep`: the file is kept as an asset next (`asset`).
   */
  area: (photoId: string, area: AreaJob, keep = false) =>
    ask<AreaReport | null>((id) => ({
      type: 'area',
      id,
      photoId,
      area,
      keep,
    })),

  /** Where an area is and how much of its picture it covers, and of each of `lines` across it, no file made of it; null when it is empty. */
  areaMeasure: (photoId: string, area: AreaJob, lines?: number) =>
    ask<AreaExtent | null>((id) => ({
      type: 'area-measure',
      id,
      photoId,
      area,
      lines,
    })),

  /**
   * The same as bytes, no file made of it: for the line round a selection
   * that looks at the photo (`selections.mask` keeps it).
   */
  areaMask: (
    photoId: string,
    area: AreaJob,
    {
      of,
      small,
      finding,
    }: {
      /** Who asks for it again and again: a later one of the same leaves the one before. */
      of?: string;
      /** How large it is to be, for a small picture of a layer's (`step`) mask: no model is asked for it, and it fails without what one said for that layer. */
      small?: Size & { step: string };
      /** Hears how many strokes on its edge were found again, of how many. */
      finding?: (found: number, of: number) => void;
    } = {},
  ) =>
    ask<MaskBytes>(
      (id) => ({ type: 'area-mask', id, photoId, area, of, small }),
      [],
      finding &&
        ((message) => {
          const [found, many] = message.split('/').map(Number);
          finding(found, many);
        }),
    ),

  /** Its mask is not wanted any more: work on its edge is left where it is, and what was asked for fails. */
  leaveAreaMask: (photoId: string, of: string) =>
    worker?.postMessage({ type: 'area-leave', photoId, of }),

  /**
   * What the last stroke of an area's parts took is found by another worker
   * (`selections.spreadLaid`): it is waited for, not worked out again, by
   * what is asked of the area from here on.
   */
  areaRubbed: (photoId: string, area: AreaJob, found: Promise<Laid | null>) => {
    if (!worker) return;
    const tell = (came?: { laid?: Laid | null }) =>
      worker?.postMessage(
        { type: 'area-rubbed', photoId, area, came } satisfies WorkerRequest,
        came?.laid ? [came.laid.data.buffer] : [],
      );
    tell();
    found.then(
      (laid) => tell({ laid }),
      () => tell({}),
    );
  },

  /** What an area's edge is refined on, and what is painted on it, but for what is `known`: what the hand is followed by. */
  areaEdge: (photoId: string, area: AreaJob, known?: KnownEdge) =>
    ask<PaintedEdge>((id) => ({ type: 'area-edge', id, photoId, area, known })),

  /**
   * What the picture an area would look at says of a place on it, before
   * anything is selected there (`selection/answers.ts`). `passing`: a
   * point only passed on the way to a press; `status` hears what a model is
   * doing (English: the editor translates).
   */
  answer: (
    photoId: string,
    job: AnswerJob,
    {
      passing = false,
      status,
    }: { passing?: boolean; status?: (message: string) => void } = {},
  ) =>
    ask<AreaAnswer>(
      (id) => ({ type: 'answer', id, photoId, job, passing }),
      [],
      status,
    ),

  /** The line round what is selected, drawn off the window (`render/mask/selections.ts`). */
  selections,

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

  /** A video or sound file, its pictures and its sound (`Media.open`). */
  openMedia: (blob: Blob) => media.open(blob),

  /** What a timeline sounds like (`Media.mix`). */
  mixMedia: (...given: Parameters<Media['mix']>) => media.mix(...given),

  /** An animated GIF to give frames to, written on a thread of its own; close it at the end. */
  makeGif: (plan: GifPlan) => new GifMaker(gifWorker, plan),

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
   * Each layer record of a Photoshop file, in the file's order, its colors
   * from the file's mode and profile in the working space (`PsdFacts`'s
   * `ownColors`); null for one without pixels.
   */
  psdLayers: (file: Blob) =>
    ask<(PsdLayerBytes | null)[]>((id) => ({ type: 'psd-layers', id, file })),

  /**
   * The edge of an area as a path, 0–1 of the picture, where it is half in:
   * the render worker draws the area, the trace worker finds its edge.
   * Empty when nothing is in it. `within`: how many pixels of the picture
   * it may lie off; the more, the fewer its points.
   */
  areaOutline: (photoId: string, area: AreaJob, within?: number) =>
    tracer.outline(
      () => ask<MaskBytes>((id) => ({ type: 'area-mask', id, photoId, area })),
      { within },
    ),

  /** A DXF file as a drawing, read by the trace worker. */
  readDrawing: (file: Blob) => tracer.drawing(file),

  /**
   * Traces a picture (what shows, or a layer alone) into vector shapes: the
   * render worker draws it after the run in progress, the trace worker
   * traces it (one trace at a time), and the answer is the shapes, in the
   * picture's own pixels, the lowest first. `status` hears what it is doing meanwhile (English: the editor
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

  /**
   * What is on the screen of a photo at 100 % and over, as the view moves
   * and as another picture shows there; null once it is shown
   * smaller, or goes from the screen: that takes nothing away from the
   * next step's, there already. While a value that shows only there is
   * dragged, runs give it in the photo's own pixels (`RunHandlers.onPart`).
   */
  seen(photoId: string, key: string, now: Omit<SeenPart, 'key'> | null) {
    const before = seen.get(photoId);
    const part = now && { key, ...now };
    if (
      part
        ? before &&
          sameView(before, part) &&
          before.shows === part.shows &&
          before.through === part.through
        : before?.key !== key
    ) {
      return;
    }
    if (part) seen.set(photoId, part);
    else seen.delete(photoId);
    if (sources.has(photoId)) post({ type: 'seen', photoId, seen: part });
  },

  /**
   * What models drew of a photo before (`pictureFile`), by key, given back
   * as it is opened again: no model draws those again.
   */
  givePictures(photoId: string, files: Record<string, Blob>) {
    if (sources.has(photoId)) post({ type: 'give-pictures', photoId, files });
    else given.set(photoId, { ...given.get(photoId), ...files });
  },

  /**
   * What a model answered, by its key (`onDrew`), as a file nothing is lost
   * in; null when it isn't all here. `too large`: it would take more than
   * `most` bytes, and wasn't packed.
   */
  pictureFile: (key: string, most = Number.POSITIVE_INFINITY) =>
    ask<Blob | 'too large' | null>((id) => ({
      type: 'picture-file',
      id,
      key,
      most,
    })),

  /** Ends a run's wait to settle, so it computes at full size now. */
  flush(photoId: string) {
    if (worker) post({ type: 'flush', photoId });
  },

  /** Ends a run whose picture was taken and whose file nobody wants: a bake waits for the run there is. */
  halt(photoId: string) {
    const revision = (revisions.get(photoId) ?? 0) + 1;
    revisions.set(photoId, revision);
    runs.get(photoId)?.resolve('stale');
    runs.delete(photoId);
    if (worker) post({ type: 'halt', photoId, revision });
  },

  close(photoId: string) {
    sources.delete(photoId);
    seen.delete(photoId);
    given.delete(photoId);
    revisions.delete(photoId);
    sent.delete(photoId);
    runs.get(photoId)?.resolve('stale');
    runs.delete(photoId);
    if (worker) post({ type: 'drop', photoId });
  },
};
