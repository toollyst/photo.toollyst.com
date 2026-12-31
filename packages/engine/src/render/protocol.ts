import type { AvifJob } from '../avif-worker/protocol';
import type { ColorSettings } from '../color/settings';
import type { AreaModify, AreaOp, AreaShape } from '../core/area/area';
import type { Affine } from '../core/place/affine';
import type { LayerData, Rect, Size } from '../core/types';
import type { PixelBox } from '../retouch/pixels';
import type { CalcBlend } from '../selection/calculations';
import type { CanvasLimit } from './canvas';
import type { PdfX } from './export/pdf-file';
import type { DeviceNotice } from './gpu/device';

export type { DeviceNotice };

/**
 * What a request says when a photo it reads changed while it was worked
 * out and no run of either is coming that would change it again: asked
 * again, it reads the photos as they show now.
 */
export const CHANGED_MEANWHILE =
  'A photo it reads changed while it was being worked out; ask again.';

/** Whether `error` is `CHANGED_MEANWHILE`. */
export const changedMeanwhile = (error: unknown) =>
  error instanceof Error && error.message === CHANGED_MEANWHILE;

/** Why a photo's run failed: the photo whose run failed first (its own, or one its steps read), and why (English). */
export type Failure = { photoId: string; why: string };

/**
 * A run that failed because a photo its steps read failed (`read`, the
 * first of them): the window says so by that photo's name.
 */
export class ReadFailed extends Error {
  constructor(
    readonly read: Failure,
    message: string,
  ) {
    super(message);
  }
}

/** A part of a photo's last result to measure: `area` (0–1 of it, on whole pixels), at most `longestSide` on its long side. */
export type MeasurePart = { area: Rect; longestSide: number };

/**
 * A photo's last result measured (`measure`): each part asked, in order,
 * as floats (RGBA row by row, straight alpha, the working space's values
 * as they are: past white and outside sRGB too), and the size of the
 * whole picture.
 */
export type MeasuredPixels = {
  frame: Size;
  parts: { width: number; height: number; data: Float32Array<ArrayBuffer> }[];
};

/** A picture as the press's ink: four bytes a pixel (C, M, Y, K; 0 none, 255 full), its alpha a byte a pixel, and the press's ICC profile. */
export type SeparatedInk = {
  ink: Uint8Array<ArrayBuffer>;
  alpha: Uint8Array<ArrayBuffer>;
  icc: Uint8Array;
  width: number;
  height: number;
};

/** What the device allows, measured on the main thread and sent when the worker starts. */
export type EngineConfig = {
  canvas: CanvasLimit;
  /**
   * Bytes the worker keeps (its one budget: pixels, the GPU's pool and
   * tables) before the least recently used go to the scratch or are let go.
   */
  memory: number;
  /**
   * The disk's scratch: the app's folder for it and the bytes it may fill
   * (`roomOnDisk`). Without one, pixels past the budget are let go.
   */
  scratch?: { folder: FileSystemDirectoryHandle; room: number } | null;
};

/** A photo as the engine opened it. */
export type SourceInfo = Size & {
  thumb: Blob;
  /** Set when the photo was too large for this device and opened scaled down. */
  original?: Size;
  /** The scaled-down photo as a file, used in place of the original from then on. */
  file?: Blob;
  /** Its light past white was asked for, and the file has some. */
  hdr?: true;
};

/** A board inside another, as a step on it carries it (`StepJob.nested`). */
export type NestedBoard = { board: string; boardFrom?: 'below' };

/**
 * One step as the worker sees it: an ordered list of layers. Steps of one
 * board share `board`; the first holds the board's own `board` layer.
 */
export type StepJob = {
  id: string;
  enabled: boolean;
  layers: LayerData[];
  board?: string;
  /**
   * `below`: the board starts as the picture under it, not see-through, so
   * its steps change everything below (an adjustment layer).
   */
  boardFrom?: 'below';
  /**
   * The boards inside `board` the step is on, outermost first (a layer in
   * a layer): each draws on the one around it, as `board` draws on the
   * picture. The first step of each holds its own `board` layer.
   */
  nested?: NestedBoard[];
  /**
   * What a clipping mask (`mask: 'layer'`) of this step's layers clips by:
   * the steps that draw it, by the id the mask names. Carried in the job so
   * the step's cache key changes whenever they do.
   */
  clips?: Record<string, StepJob[]>;
  /**
   * How many times the step was tried again after it failed: a job like the
   * one that failed but for this is calculated, not answered with that
   * failure.
   */
  attempt?: number;
};

/**
 * What Subject or Color looks at, when not the area's picture: a layer's
 * steps drawn alone (`jobs`), the photo's first steps (`under`), or, in a
 * layer's live mask, what that layer draws (`own`) or another layer drawn
 * alone as the step carries it (`clip`, its id: `liveAreaDraw`).
 */
export type SampledJob = {
  jobs?: StepJob[];
  under?: StepJob[];
  own?: true;
  clip?: string;
};

/** A shape or change that looks at the picture, with what it looks at as steps. */
type Looking<T> = T extends unknown
  ? Omit<T, 'from' | 'upTo'> & SampledJob
  : never;

/**
 * A shape of an area selection as the worker draws it: a layer comes as
 * its steps, and so does what Subject or Color looks at.
 */
export type AreaShapeJob =
  | Extract<
      AreaShape,
      { kind: 'rect' | 'ellipse' | 'lasso' | 'linear' | 'radial' }
    >
  | ({ kind: 'subject' } & SampledJob)
  | ({
      kind: 'color';
      x: number;
      y: number;
      tolerance: number;
      contiguous: boolean;
    } & SampledJob)
  /** A layer's shape: its steps drawn alone, or, in a live mask, the layer the step carries (`clip`). */
  | { kind: 'layer'; jobs: StepJob[]; clip?: string }
  | {
      kind: 'calc';
      source: AreaDraw;
      onto: AreaDraw;
      blend: CalcBlend;
      opacity: number;
    }
  | Looking<
      Extract<
        AreaShape,
        {
          kind:
            | 'range'
            | 'focus'
            | 'quick'
            | 'channel'
            | 'sky'
            | 'people'
            | 'object'
            | 'depth';
        }
      >
    >
  | Extract<AreaShape, { kind: 'paint' | 'pixels' }>
  | { kind: 'area'; area: AreaDraw }
  | { kind: 'moved'; area: AreaDraw; matrix: Affine };

/** A change of the selection so far, as the worker makes it (`AreaModify`). */
export type AreaModifyJob =
  | Extract<AreaModify, { amount: number }>
  | Looking<Extract<AreaModify, { kind: 'grow' | 'similar' | 'refine' }>>;

/** An area selection's shapes, soft edge and inversion, as the worker draws them. */
export type AreaDraw = {
  parts: { op: AreaOp; shape: AreaShapeJob }[];
  feather: number;
  invert: boolean;
  modify?: AreaModifyJob[];
};

/**
 * An area selection (`core/area/area.ts`) as the worker draws it, on the picture
 * `under` makes: that gives its size, and what Subject and Color look at.
 */
export type AreaJob = AreaDraw & { under: StepJob[] };

/**
 * What Image Trace looks at: the picture `under` makes (what shows, before
 * export settings), or `jobs`, a layer's steps, drawn alone on a clear
 * picture that size.
 */
export type TraceJob = { under: StepJob[]; jobs?: StepJob[] };

/** A pixel file's straight RGBA bytes, as `read-pixel-file` replies. */
export type PixelBytes = {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
};

/**
 * An area drawn as a mask over its whole picture, opaque where it is: a
 * float TIFF (`codecs/float-tiff.ts`), and the box of the pixels it covers
 * (`maskBounds`, in the frame's pixels; null when none is over its
 * threshold), measured as the file was written so the window needn't read
 * the mask for it.
 */
export type AreaReport = {
  blob: Blob;
  frame: Size;
  bounds: PixelBox | null;
};

export type StepReport = {
  stepId: string;
  /** Changes whenever the step's pixels do, so unchanged steps can be skipped. */
  chain: string;
  width: number;
  height: number;
  thumb: Blob;
  /** The step handed its input through (bypassed or failed). */
  passthrough: boolean;
  /**
   * The steps that couldn't be drawn: the step itself or, on a layer, every
   * one of the layer's so far, each its own (one of a layer's steps in the
   * middle may never report on its own).
   */
  failed?: StepFailure[];
  /**
   * What the step gave when it was last computed like this (an undo, a
   * value gone back to): its thumbnail and size are right, its full-size
   * pixels are being made again. Until it reports without this, its
   * preview is what there is to show.
   */
  pending?: true;
};

/** A step that couldn't be drawn, and why: what was drawn is without it. */
export type StepFailure = { stepId: string; why: string };

/** One file of an output cut in pieces: a split's tile, or an artboard. */
export type TileReport = {
  blob: Blob;
  width: number;
  height: number;
  thumb: Blob;
  /** The artboard's name; a split's tiles have none. */
  name?: string;
};

export type OutputReport = {
  /** `null` when nothing changed, so the source file is the output. */
  blob: Blob | null;
  width: number;
  height: number;
  thumb: Blob | null;
  /** Something the user should know, e.g. a target size that wasn't reached. */
  note?: string;
  /** Why no file could be made of it (`blob` is null): an AVIF whose encoder couldn't be downloaded. */
  unmade?: string;
  /** An HDR photo's: the result has light past white (an HDR file of it is brighter than an ordinary one). */
  light?: true;
  /**
   * Separate files when artboards or a `split` layer cut the output;
   * empty otherwise.
   */
  tiles: TileReport[];
  /** The output as a PDF when a `pdf` layer asks for one. */
  document?: DocumentReport;
};

export type DocumentReport = { blob: Blob; pages: number };

/** One SVG file of a design: an artboard's (named), or the whole picture's. */
export type SvgPage = { name?: string; blob: Blob };

/** What is asked of a zlib stream (`deflate-stream`). */
export type StreamStep =
  | { do: 'open' | 'finish' | 'abort' }
  | { do: 'push'; bytes: Uint8Array<ArrayBuffer> };

/**
 * A step computed on a smaller copy while its full-size result is pending.
 * Fetch its pixels with `frame(…, { preview: true })`.
 */
export type PreviewReport = {
  stepId: string;
  chain: string;
  /** The full-size result's size, estimated from the preview. */
  width: number;
  height: number;
};

/**
 * Steps drawn into pixels of their own (merge, rasterize, stamp): the
 * picture cut to what they drew, as a float TIFF (`codecs/float-tiff.ts`,
 * what an asset's file is), and where it sits on the frame.
 */
export type BakeReport = {
  blob: Blob;
  /** The cut, in pixels of the frame. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** The frame the steps were drawn on. */
  frame: Size;
};

/** A node whose pixels can be fetched: the source or a step. */
export type FrameKey = 'source' | (string & {});

export type WorkerRequest =
  | { type: 'config'; config: EngineConfig }
  /** Replies with a SourceInfo when `id` is set. */
  /**
   * `bits`: a sample of the file the photo came from, when more than 8.
   * `from`: another photo whose last result is the source, in floats
   * (`blob` its file); its bits too.
   */
  | {
      type: 'open';
      id?: number;
      photoId: string;
      blob: Blob;
      bits?: number;
      from?: string;
      /** Read the light past white the file has, if it has some. */
      hdr?: boolean;
    }
  | {
      type: 'run';
      photoId: string;
      revision: number;
      steps: StepJob[];
      /**
       * Milliseconds to wait after the preview before computing at full
       * size, so a slider drag previews every move and computes once.
       */
      settle?: number;
      /**
       * Whether a large photo is previewed first (the screen's runs); a
       * run only for its file computes at full size alone.
       */
      preview?: boolean;
      /**
       * Whether its result stays on the GPU till the photo closes: a run
       * only for its file, read right after it (Export's files, measures).
       */
      keep?: boolean;
    }
  | {
      type: 'frame';
      id: number;
      photoId: string;
      key: FrameKey;
      /** Scale down to this many pixels on the long side, e.g. for the screen. */
      maxSide?: number;
      /** Give a step's preview while its full-size result isn't ready. */
      preview?: boolean;
      /** An HDR photo's with its light past white, for a screen that shows it; else its SDR picture. */
      hdr?: boolean;
    }
  | {
      type: 'export';
      id: number;
      photoId: string;
      key: FrameKey;
      format: string;
      quality: number;
    }
  /**
   * The last run as an SVG file: vector layers on top stay vectors, the
   * rest goes in as pictures (see `vectorPlan`).
   */
  | { type: 'svg'; id: number; photoId: string }
  /** The last run as a vector PDF, by the same plan as the SVG file. */
  | {
      type: 'vector-pdf';
      id: number;
      photoId: string;
      pdfx?: PdfX;
      /** The document's resolution: the pages that big. */
      ppi?: number;
    }
  /**
   * Pixels kept apart from the steps (an asset), by id, for the layers that
   * draw them; `null` forgets them. Assets never change, so an id always
   * means the same pixels.
   */
  | { type: 'asset'; assetId: string; blob: Blob | null }
  /**
   * Draws `draw` at full size over the result of `under` (the photo's steps
   * below them), or over a clear picture the same size when `clear`, and
   * replies with a BakeReport (null when nothing was drawn) and the steps
   * that couldn't be drawn.
   */
  | {
      type: 'bake';
      id: number;
      photoId: string;
      under: StepJob[];
      draw: StepJob[];
      clear: boolean;
      /** Keeps only what is inside this area (a copy of a selection). */
      area?: AreaJob;
    }
  /**
   * Draws an area selection over its whole picture, as a mask, and
   * replies with an AreaReport, or null when the area is empty.
   */
  | { type: 'area'; id: number; photoId: string; area: AreaJob }
  /**
   * Reads a float TIFF (an asset's file) by the file workers and replies
   * with its straight RGBA bytes (`PixelBytes`, handed over): a mask's one
   * sample is the alpha, over black. The window never inflates (RT-143).
   */
  | { type: 'read-pixel-file'; id: number; file: Blob }
  /**
   * Writes bytes as a float TIFF by the file workers and replies with the
   * file: RGBA, or one a pixel (`samples` 1, a mask's alpha). The bytes
   * are handed over. The window never deflates (RT-143).
   */
  | {
      type: 'write-pixel-file';
      id: number;
      width: number;
      height: number;
      samples: 1 | 4;
      data: Uint8ClampedArray<ArrayBuffer>;
    }
  /**
   * Floats as a float TIFF, written by the file workers: one a pixel (a
   * mask's coverage, as it is), or RGBA brought from `profile` (and
   * `linear` light) into the working space. Replies with the file.
   */
  | {
      type: 'write-float-file';
      id: number;
      width: number;
      height: number;
      samples: 1 | 4;
      data: Float32Array<ArrayBuffer>;
      profile?: Uint8Array;
      linear?: boolean;
    }
  /**
   * A Deflate stream inflated by a file worker (a ZIP's file: raw
   * Deflate when `raw`), never past `most` bytes: replies with it, or
   * null past `most`. The window inflates none of the person's files.
   */
  | { type: 'inflate'; id: number; file: Blob; raw: boolean; most?: number }
  /**
   * Bytes (handed over) compressed as zlib by a file worker: replies with
   * them. The window deflates none of its files.
   */
  | { type: 'deflate'; id: number; bytes: Uint8Array<ArrayBuffer> }
  /**
   * A zlib stream made a piece at a time by a file worker, named by `key`:
   * opened, then `push` (bytes handed over) and `finish`, each replied to
   * with what has come out by then; `abort` lets it go.
   */
  | { type: 'deflate-stream'; id: number; key: number; step: StreamStep }
  /**
   * Reads a TIFF the person opens, its Deflate pieces inflated by the
   * file workers, and replies with its first picture's straight RGBA bytes
   * (`PixelBytes`, handed over), 8 bits a sample.
   */
  | { type: 'decode-picture'; id: number; file: Blob }
  /**
   * Measures the photo's last result after the run in progress
   * (`MeasuredPixels`, handed over): each part read at its own pixels
   * when it fits `longestSide`, else drawn smaller.
   */
  | { type: 'measure'; id: number; photoId: string; parts: MeasurePart[] }
  /**
   * Separates a picture file for the press (`SeparatedInk`, handed over):
   * read at its own depth, separated on the GPU in floats with `settings`,
   * laid on white first when `flat`.
   */
  | {
      type: 'separate';
      id: number;
      file: Blob;
      settings?: ColorSettings;
      flat: boolean;
    }
  /** The answer to `model-port`: the layers' port to the model worker. */
  | { type: 'model-port'; port: MessagePort }
  /** The model worker stopped: what was asked of it fails. */
  | { type: 'models-lost' }
  /** The answer to `file-ports`: a port to each file worker. */
  | { type: 'file-ports'; ports: MessagePort[] }
  /** A file worker stopped: what was asked of them fails. */
  | { type: 'files-lost' }
  /** Drops an item's model (removed or updated): the next use asks again. */
  | { type: 'forget-model'; item: string }
  /**
   * The picture a trace looks at (`job`), after the run in progress:
   * replies with its RGBA bytes (`PixelBytes`, handed over), which the
   * window hands the trace worker.
   */
  | { type: 'trace-picture'; id: number; photoId: string; job: TraceJob }
  /** An AVIF the worker asked for (`avif`): its file, or why there is none. */
  | {
      type: 'avif';
      id: number;
      file?: Uint8Array<ArrayBuffer>;
      error?: string;
    }
  /** An installed font's bytes the worker asked for (`font`); null when the device has none. */
  | { type: 'font'; id: number; blob: Blob | null }
  /** Stops waiting to settle and computes at full size now. */
  | { type: 'flush'; photoId: string }
  | { type: 'drop'; photoId: string }
  /** Times one layer on a made-up picture (`BenchResult`); the speed budget's bench. */
  | {
      type: 'bench';
      id: number;
      kind: string;
      width: number;
      height: number;
      runs: number;
      engine: BenchEngine;
    }
  /** Compares one layer's GPU result with its 8-bit one (`ParityResult`). */
  | { type: 'parity'; id: number; kind: string; width: number; height: number }
  /** Compares a GPU part (`PARTS` in `bench.ts`: blending, blurring, placing …) with the 8-bit one or the exact result, case by case. */
  | {
      type: 'parity-part';
      id: number;
      part: string;
      width: number;
      height: number;
    }
  /** Runs a release gate's hook (`bench-gates.ts`: G3's goldens, the pipeline against the GPU layer, G8's device loss) with its input. */
  | { type: 'gate'; id: number; gate: string; input: unknown }
  /** For tests: holds the next merge at full size before its first piece (`merge-hold.ts`); replies once one waits. */
  | { type: 'hold-merge'; id: number }
  /** For tests: replies how many merges were made a band at a time. */
  | { type: 'banded-merges'; id: number }
  | { type: 'release-merge' };

/** The engine a bench times: today's 8-bit canvas one or the GPU one. */
export type BenchEngine = 'canvas' | 'gpu';

/** How far a layer's GPU result is from its 8-bit one, in levels of 255. */
export type ParityResult = {
  kind: string;
  props: Record<string, unknown>;
  max: number;
  mean: number;
  /** The share of channels more than a level apart. */
  over: number;
  /** Either engine failed where the other didn't, or both differently. */
  error?: string;
  /** Both engines failed alike, so nothing was compared: why. */
  untested?: string;
  /** The same as a preview: a picture half the size at scale 0.5. */
  half?: Pick<ParityResult, 'max' | 'mean' | 'over'>;
};

/** One layer's time on a picture: each run's milliseconds, with the settings it ran with. */
export type BenchResult = {
  kind: string;
  engine: BenchEngine;
  props: Record<string, unknown>;
  ms: number[];
  /** The layer handed its input through: it had nothing to do. */
  passthrough: boolean;
};

/** How far a long layer is: pieces (a model's tiles) done of all of them. */
export type StepProgress = { done: number; total: number };

export type WorkerMessage =
  | { type: 'step'; photoId: string; revision: number; report: StepReport }
  /** Every step of the run that couldn't be drawn, in their order (none, most often): said once its pixels are there, before its output. */
  | {
      type: 'undrawn';
      photoId: string;
      revision: number;
      failed: StepFailure[];
    }
  /**
   * `chain` is what the output was made from: what steps of other photos
   * reading this one key their results by (`photoChain`).
   */
  | {
      type: 'output';
      photoId: string;
      revision: number;
      report: OutputReport;
      chain: string;
    }
  | {
      type: 'failed';
      photoId: string;
      revision: number;
      error: string;
      /** The photo its steps read whose run failed first, and why (`ReadFailed`). */
      read?: Failure;
    }
  /**
   * What a slow layer is doing (`message`), or how far a long one is
   * (`progress`: pieces done of all of them).
   */
  | {
      type: 'status';
      photoId: string;
      revision: number;
      message?: string;
      progress?: StepProgress;
    }
  | {
      type: 'preview';
      photoId: string;
      revision: number;
      report: PreviewReport;
    }
  | { type: 'reply'; id: number; value?: unknown; error?: string }
  /** What a slow request (a trace's picture) is doing, before its reply. */
  | { type: 'progress'; id: number; message: string }
  /**
   * A layer needs a model: the main thread starts the model worker, if it
   * has not yet, and answers with a `model-port` request.
   */
  | { type: 'model-port' }
  /**
   * Pixels are to be written or read as a file: the main thread starts the
   * file workers, if it has not yet, and answers with a `file-ports`
   * request.
   */
  | { type: 'file-ports' }
  /** A picture to encode as an AVIF, by the AVIF worker the window holds: answered with `avif`. */
  | { type: 'avif'; id: number; job: AvifJob }
  /** An AVIF asked for is not wanted any more: no answer comes. */
  | { type: 'avif-stop'; id: number }
  /** Text needs an installed font: the main thread answers with its bytes. */
  | { type: 'font'; id: number; name: string }
  /**
   * Told once: the engine runs on the software adapter (no GPU it can
   * use), the same results, slower.
   */
  | { type: 'notice'; notice: DeviceNotice }
  /**
   * The GPU device was lost (its process restarted, the machine slept):
   * what it held is read back or computed again as it is asked for, so
   * the window asks for its frames again.
   */
  | { type: 'device-lost' };
