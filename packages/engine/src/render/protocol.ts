import type { PressReading } from '../color/inks';
import type { SpotInks } from '../color/spots';
import type { AreaModify, AreaOp, AreaShape, Sampled } from '../core/area/area';
import type { ClipView, LevelCounts, MeanColor } from '../core/color/histogram';
import type { ScopeAsk, Within } from '../core/color/scopes';
import type { Affine } from '../core/place/affine';
import type { LayerData, Rect, Size, Stroke } from '../core/types';
import type { BandShare } from '../layers/mixer/bands';
import type { PixelBox } from '../retouch/pixels';
import type { AnswerJob } from '../selection/answers';
import type { CalcBlend } from '../selection/calculations';
import type { Laying, PaintedTile } from '../selection/edging/strokes';
import type { Laid } from '../selection/spread/lay';
import type { EffectPart } from '../style/effects';
import type { CanvasLimit } from './canvas';
import type { TableAsk } from './color-table';
import type { ElsewhereKind } from './elsewhere';
import type { PdfX } from './export/pdf-file';
import type { KnownAnswers, StepAnswer } from './models/kept-answer';
import type { SentStep } from './screen/steps-sent';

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
};

/** A photo opened of another's pixels: how large it is, and the steps that couldn't be drawn. */
export type MadeInfo = Size & {
  failed: StepFailure[];
  /** The photos a merge found no place for: they show nothing the others do. */
  leftOut?: string[];
};

/** How far a long request is: what it is at, and pieces done of all of them. */
export type HowFar = { message: string; done?: number; total?: number };

/** How the pixels are wanted. */
export type MadeAs = {
  /** Made this large where they are larger: a photo on a page takes no more than it shows. */
  as?: Size;
  /** From the copy a large photo is previewed on: soon, for a screen. */
  quick?: boolean;
  /** Written to the disk's scratch at once and let go of, until something reads it: one of many merged. */
  rest?: boolean;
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
  layers: readonly LayerData[];
  /** It draws the photo itself, under what crops and turns it: Camera RAW, the noise taken out, the lens. */
  photoSide?: true;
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
   * It works on the layer it is on as that one shows: after its board is
   * moved or bent as one picture (`placement`), at places of the photo.
   */
  onShown?: true;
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
  ? Omit<T, keyof Sampled> & SampledJob
  : never;

/** The subject as a cutout keeps it: its edge by that layer's values, what a model said found as that layer (`step`) keeps it. */
export type CutBy = { step: string; refine: number; edge: number };

/**
 * A shape of an area selection as the worker draws it: a layer comes as
 * its steps, and so does what Subject or Color looks at.
 */
export type AreaShapeJob =
  | Extract<
      AreaShape,
      { kind: 'rect' | 'ellipse' | 'lasso' | 'linear' | 'radial' }
    >
  | ({ kind: 'subject'; cut?: CutBy } & SampledJob)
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
            | 'color'
            | 'range'
            | 'focus'
            | 'quick'
            | 'channel'
            | 'sky'
            | 'people'
            | 'named'
            | 'object'
            | 'depth';
        }
      >
    >
  | Extract<AreaShape, { kind: 'pixels' }>
  /** Looked at by strokes with an auto mask alone (`Stroke.autoMask`). */
  | (Extract<AreaShape, { kind: 'paint' }> & Pick<SampledJob, 'jobs'>)
  | { kind: 'area'; area: AreaDraw }
  | { kind: 'moved'; area: AreaDraw; matrix: Affine };

/**
 * Where a picture's noise is read from when it was cropped or turned: the
 * steps that make it with nothing cut off, so it is the same however it is
 * cropped, and how much smaller than that the picture was made (1 or less).
 */
export type NoiseJob = { under: StepJob[]; by: number };

/** A change of the selection so far, as the worker makes it (`AreaModify`). */
export type AreaModifyJob =
  | Extract<AreaModify, { amount: number }>
  | Looking<
      Extract<AreaModify, { kind: 'grow' | 'similar' | 'refine' | 'hair' }>
    >
  | (Looking<Extract<AreaModify, { kind: 'edge' }>> & {
      /** Left out: from the picture its edge is found in. */
      noise?: NoiseJob;
    });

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

/** A Photoshop file's layer in the working space, straight RGBA in its box: bytes, or floats of a deeper file. */
export type PsdLayerBytes = {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer> | Float32Array<ArrayBuffer>;
};

/** A pixel file's straight RGBA bytes, as `read-pixel-file` replies. */
export type PixelBytes = {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
};

/**
 * An area drawn as a mask over its whole picture, opaque where it is: a
 * float TIFF (`codecs/float-tiff.ts`), and the box of the pixels it covers
 * (`maskBand`, in the frame's pixels; null when none is over its
 * threshold), measured as the file was written so the window needn't read
 * the mask for it.
 */
export type AreaReport = AreaExtent & {
  blob: Blob;
  /** What its pixels are held by in the worker, to say as it is kept (`asset`), so its file isn't read back. */
  held?: number;
};

/** Where an area is on its picture, and how much of it that is. */
export type AreaExtent = {
  frame: Size;
  bounds: PixelBox | null;
  /** How much of the frame it covers where a fill would draw (alpha over `FILLED`), 0–1. */
  share: number;
  /** Where they were asked for: how much of each of so many lines across it, from its top, it covers, however softly, 0–1. */
  lines?: number[];
};

/** A mask in memory, no file of it: a byte a pixel, 0 none of it, 255 all of it. */
export type MaskBytes = {
  width: number;
  height: number;
  data: Uint8Array<ArrayBuffer>;
};

/** What a selection's edge is refined on, and what is painted on it: bytes, handed over. */
export type PaintedEdge = Size & {
  /** The mask before any of it, by name. */
  name: string;
  /** Where the picture lies in the one it was first refined on. */
  at: Laying;
  /** That mask, a byte a pixel; null: the one already known. */
  first: Uint8Array<ArrayBuffer> | null;
  /** How many of its strokes, from the first, are on it. */
  laid: number;
  /** By tile (`selection/edging/strokes.ts`), but for those already known. */
  tiles: Map<number, PaintedTile>;
  /** Every tile painted, by name: one of the same name is the same. */
  names: Map<number, number>;
};

/** What of a `PaintedEdge` is at hand already. */
export type KnownEdge = {
  name: string;
  tiles: ReadonlyMap<number, number>;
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

/**
 * A step computed on a smaller copy while its full-size result is pending.
 * Fetch its pixels with `frame(…, { preview: true })`.
 */
export type PreviewReport = {
  stepId: string;
  chain: string;
  /** Not finished: a long layer goes on under it, and this is one of its pictures on the way, each its own number. */
  soFar?: number;
  /** The full-size result's size, estimated from the preview. */
  width: number;
  height: number;
};

/**
 * What is on the screen at 100 % and over (`seen`), drawn in the photo's
 * own pixels while the full-size picture is still to come (`part.ts`):
 * where it lies in that picture, and the pixels, handed over.
 */
export type PartReport = PartPicture & {
  /** The step it is the picture after. */
  key: FrameKey;
  /** What it was made from: the same as that step's full-size picture. */
  chain: string;
  /** Not finished yet (`PreviewReport.soFar`). */
  soFar?: number;
  /**
   * It is only a piece of what is on the screen, which is `of` in that
   * picture: what was shown round it stays. `last`: nothing of it is still
   * to come. Left out, it is all of it.
   */
  piece?: { of: PixelBox; last: boolean };
};

/** A picture as a press's ink: four bytes a pixel (0 none, 255 full), its alpha a byte a pixel, and the press's profile. */
export type Separated = Size & {
  ink: Uint8Array;
  alpha: Uint8Array;
  icc: Uint8Array;
};

/** A print for a file: the picture the press's four print, lossless, and how much of each of its own inks (0–255) there is. */
export type ProofFile = Size & { picture: Blob; amounts: Uint8Array[] };

/** What a picture comes to on paper, and where it changes: a selection's pixels, null when nowhere or not asked. */
export type OnPress = PressReading & { mask: AreaReport | null };

/** What the window shows of a photo at 100 % and over. */
export type SeenPart = {
  /** The step it is the picture after. */
  key: FrameKey;
  /** The part of that picture, 0–1. */
  rect: Rect;
  /**
   * How large that is on the screen, in CSS pixels: no more of the photo's
   * own are drawn at once while a value is dragged, its middle first.
   */
  room: Size;
  /** What the picture that shows there now was made from (a step's chain, or `source`); null when that isn't known: only all of it takes its place. */
  shows: string | null;
  /** The color view it is seen through (`frame`'s `through`). */
  through?: string;
};

/** A part of a picture, in that one's own pixels: where it lies in it, how large that is, and the pixels. */
export type PartPicture = PixelBox & { whole: Size; picture: ImageBitmap };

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

/** Steps to draw as a picture: over the result of `under`, or on a clear picture as large. */
export type PaintJob = { under: StepJob[]; draw: StepJob[]; clear: boolean };

/** What a `paint` replies with: a picture, and where it lies on one of the size asked for. */
export type Painted = PixelBox & { picture: ImageBitmap };

/** What a `bake` replies with. */
export type BakeReply = {
  /** Null when the steps draw nothing. */
  report: BakeReport | null;
  /** The steps that couldn't be drawn: the pixels are without them. */
  failed: StepFailure[];
  /** With `known`: an enlarging was drawn without its model, nothing being kept of it. */
  smoothed?: true;
  /** With `effects`: each picture the style is made of, from the lowest; one that draws nothing is left out. */
  effects?: (EffectPart & { report: BakeReport })[];
};

/** A node whose pixels can be fetched: the source or a step. */
export type FrameKey = 'source' | (string & {});

/** Where one color reaches: one of the Color Mixer's, or a Point Color's within its range. */
export type ReachView =
  | { reach: 'band'; band: BandShare['id'] }
  | { reach: 'point'; color: string; range: number };

/** Where a sharpening kept to edges (Masking) reaches on the picture that comes into it: white all of it, black none. */
export type EdgesView = {
  edges: 'sharpen';
  masking: number;
  radius: number;
  /** Only this part of the picture (0–1), in the photo's own pixels, where those are there. */
  seen?: Rect;
};

/** What is looked for in a node's picture, to show over it. */
export type MarkedView = ClipView | ReachView | EdgesView;

/** What a healing stroke's source is looked for on. */
export type SourceAsk = {
  /** The photo's steps under what it reads. */
  under: StepJob[];
  /** On a picture laid there, read alone: what is on its layer under the stroke. */
  alone?: StepJob[];
  /** The steps retouched over those: their picture is read where it is drawn already. */
  over?: StepJob[];
  /** The strokes painted since that are where it looks, in order, each with its layer's kind and settings, and which it is of which step. */
  before: {
    kind: string;
    props: Record<string, unknown>;
    stroke: Stroke;
    at: { step: string; index: number };
  }[];
  stroke: Stroke;
  /** The best place (1), or the next ones. */
  place: number;
};

/** A place found: where the stroke's first point copies from (0–1), and which of the best it is. */
export type SourceFound = { from: { x: number; y: number }; found: number };

/** What is asked of a node's picture: its levels counted, where it is lost or a color reaches, or both. */
export type CountAsk = {
  key: FrameKey;
  /** Counted at this many pixels on the long side; left out, not counted. */
  side?: number;
  /** Where it is lost, or a color reaches, as a picture this large on the long side. */
  marks?: { view: MarkedView; side: number };
  /** Its colors as a colorist's scope shows them, from this many pixels on the long side. */
  scope?: ScopeAsk & { side: number };
  /** Levels and scopes count only what lies in this mask of the whole picture. */
  within?: Within;
  /** The colors at places of it (0–1), each the mean of a square of `size` pixels of the whole picture, which is `frame` of them wide. */
  colors?: {
    at: readonly { x: number; y: number }[];
    size: number;
    frame: number;
  };
  /** The table of few colors chosen from it. */
  table?: TableAsk;
  /** Its full size, waited for; else its preview while that is all there is. */
  whole?: boolean;
};

export type CountReport = {
  /** The picture counted, by what it was made from (`StepReport.chain`; one not finished by `soFarName`), or `source`. */
  chain: string;
  /** It was the preview, a smaller copy. */
  preview: boolean;
  /** The picture's own size. */
  width: number;
  height: number;
  levels?: LevelCounts;
  marks?: ImageBitmap;
  /** The scope, light on clear, and how many pixels it is of. */
  scope?: { picture: ImageBitmap; shown: number };
  /** Null where nothing shows. */
  colors?: (MeanColor | null)[];
  /** The table's colors, #rrggbb, before any is drawn as another. */
  table?: string[];
  /** Where in the picture `marks` lie (0–1), when not all over it. */
  box?: Rect;
  /** A better one is on its way: ask again soon. */
  unfinished?: boolean;
};

export type WorkerRequest =
  | { type: 'config'; config: EngineConfig }
  /** Replies with a SourceInfo when `id` is set. */
  | { type: 'open'; id?: number; photoId: string; blob: Blob }
  /** Opens a photo made of another's finished pixels, as `steps` leave them, never a file between. Replies with a MadeInfo. */
  | {
      type: 'open-made';
      id: number;
      photoId: string;
      from: string;
      steps: StepJob[];
      known?: KnownAnswers;
      how?: MadeAs;
    }
  /** What these photos were taken for (`stack/kind.ts`). Replies with a ShotsRead. */
  | {
      type: 'read-shots';
      id: number;
      ids: string[];
      stops: (number | null)[];
    }
  | {
      type: 'run';
      photoId: string;
      revision: number;
      /** Each a step, or where it was among the steps of the photo's run before (`steps-sent.ts`). */
      steps: SentStep[];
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
      /** Only the files it is cut in are wanted (artboards, a split): the whole isn't saved. */
      pieces?: boolean;
      /** What of the answers models gave before it may go by (`answering.ts`). */
      known?: KnownAnswers;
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
      /** Only this part of it, as shares of its size. */
      part?: Rect;
      /** Seen through this color view (its asset, `colorViewAsset`): for the screen. */
      through?: string;
    }
  /** What a picture comes to on paper (`PressReading`), and where it changes as a mask (`AreaReport`), when asked. */
  | {
      type: 'press';
      id: number;
      photoId: string;
      key: FrameKey;
      /** The settings, as a color view's asset. */
      view: string;
      /** The most ink there may be together, %. */
      limit: number;
      /** Measured on a copy this large at most. */
      maxSide?: number;
      mask?: boolean;
    }
  /** The ink of colors (0–255 channels), % of each, by a color view's settings; null for an RGB printer. */
  | { type: 'inks'; id: number; view: string; colors: number[][] }
  /** The ink at a place (0–1) of the source or a step, as it is there; null where nothing is, or for an RGB printer. */
  | {
      type: 'ink-at';
      id: number;
      photoId: string;
      key: FrameKey;
      view: string;
      at: { x: number; y: number };
    }
  /**
   * The photo's plates with inks of their own (`spots`), as `steps`, where
   * they are marked, make it: made once by a name (`spot-proof.ts`), then
   * shown, measured and written from until it is left. Made as a `look` is,
   * and it ends as that does. Replies with its size.
   */
  | {
      type: 'proof';
      id: number;
      photoId: string;
      key: string;
      steps: StepJob[];
      spots: SpotInks;
      ask: {
        known?: KnownAnswers;
        keptOnly?: boolean;
        full?: boolean;
        /** How far inks and what they meet go into each other, in the photo's pixels. */
        trap?: number;
      };
    }
  /** How it looks: what a view shows of the press's four with these of its own inks, one `alone`, or where there is more ink than `over`. */
  | {
      type: 'proof-show';
      id: number;
      key: string;
      ask: {
        view: string;
        inks: readonly number[];
        alone?: boolean;
        over?: number;
      };
    }
  /** What it comes to on paper (`OnPress`). */
  | {
      type: 'proof-read';
      id: number;
      key: string;
      ask: { view: string; limit: number; mask?: boolean };
    }
  /** The inks at a place (0–1), %: the press's four, then its own. */
  | {
      type: 'proof-at';
      id: number;
      key: string;
      view: string;
      at: { x: number; y: number };
    }
  /** It for a file (`ProofFile`), scaled to `size` when given. */
  | { type: 'proof-file'; id: number; key: string; size?: Size }
  | { type: 'proof-leave'; key: string }
  /** A finished picture's file separated for a color view's press (`Separated`); `flat`: laid on white first. */
  | { type: 'separate'; id: number; view: string; picture: Blob; flat: boolean }
  | {
      type: 'export';
      id: number;
      photoId: string;
      key: FrameKey;
      format: string;
      quality: number;
    }
  /** Where something is drawn on the source or a step: `DrawnOn`. */
  | { type: 'drawn'; id: number; photoId: string; key: FrameKey }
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
      /** What is drawn that stands for an ink, on a plate of its own. */
      inks?: SpotInks;
      /** How far those and what they meet go into each other, in pixels. */
      trap?: number;
    }
  /**
   * Pixels kept apart from the steps (an asset), by id, for the layers that
   * draw them; `null` forgets them. Assets never change, so an id always
   * means the same pixels.
   */
  | { type: 'asset'; assetId: string; blob: Blob | null; held?: number }
  /** Pixels and models' answers the window has and didn't give (`there`), or has no more: asked for with `bring`. */
  | {
      type: 'elsewhere';
      kind: ElsewhereKind;
      keys: readonly string[];
      there: boolean;
    }
  /** What was asked for with `bring` was sent before this, or can't be. */
  | { type: 'brought'; id: number }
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
      /** Drawn on a clear picture, as it looks over these there, or over `under` when there are none: how its blends mix is in its colors. */
      over?: StepJob[];
      /** The layer's own step whose style is drawn as the pictures it is made of (`effects`), nothing else kept. */
      effects?: string;
      /**
       * What of models' answers the photo keeps is known for these steps:
       * no model is asked. One that isn't kept fails it
       * (`MODEL_NOT_ASKED`), an enlarging is drawn without it (`Baked`).
       */
      known?: KnownAnswers;
    }
  /**
   * The same as a picture, no file made (`Painted`, null when nothing was
   * drawn): for what is only seen, or goes in a video. `to`: as large.
   */
  | ({ type: 'paint'; id: number; photoId: string; to?: Size } & PaintJob)
  /**
   * Draws an area selection over its whole picture, as a mask, and
   * replies with an AreaReport, or null when the area is empty. `keep`: its
   * file is kept as an asset next.
   */
  | {
      type: 'area';
      id: number;
      photoId: string;
      area: AreaJob;
      keep?: boolean;
    }
  /** Only measures it, no file made (`AreaExtent`); null when the area is empty. */
  | {
      type: 'area-measure';
      id: number;
      photoId: string;
      area: AreaJob;
      lines?: number;
    }
  /**
   * The same as bytes, no file made (`MaskBytes`, handed over): what the
   * line round it is drawn from. `of`: by whom it is asked again and again
   * (the photo's own line, a proposal's): one asked for later leaves the one
   * before where it is (`area-leave`: none is wanted). `progress` says how many strokes on its edge were found
   * again, of how many ("3/20").
   */
  | {
      type: 'area-mask';
      id: number;
      photoId: string;
      area: AreaJob;
      of?: string;
      /** How large it is to be, for a small picture of a layer's mask; no model is asked for it, but what it said for that layer (`step`) is used. */
      small?: Size & { step: string };
    }
  | { type: 'area-leave'; photoId: string; of: string }
  /**
   * What the last stroke of an area's parts took was found under the hand
   * already: on its way, and then `came` (null: it took nothing; left out,
   * it won't come). It isn't worked out again for them.
   */
  | {
      type: 'area-rubbed';
      photoId: string;
      area: AreaJob;
      came?: { laid?: Laid | null };
    }
  /** What an area's edge is refined on, and what is painted on it: a `PaintedEdge`, handed over. */
  | {
      type: 'area-edge';
      id: number;
      photoId: string;
      area: AreaJob;
      known?: KnownEdge;
    }
  /**
   * What the picture an area would look at says of a place on it
   * (`selection/answers.ts`), after the run in progress: an `AreaAnswer`.
   * `passing`: a point only passed on the way to a press.
   */
  | {
      type: 'answer';
      id: number;
      photoId: string;
      job: AnswerJob;
      passing: boolean;
    }
  /** What the masks the selection worker keeps take: counted in the memory budget. */
  | { type: 'selection-held'; bytes: number }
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
   * Reads a TIFF the person opens, its Deflate pieces inflated by the
   * file workers, and replies with its first picture's straight RGBA bytes
   * (`PixelBytes`, handed over), 8 bits a sample.
   */
  | { type: 'decode-picture'; id: number; file: Blob }
  /**
   * Each layer record of a Photoshop file the person opens whose colors the
   * file library doesn't read (`PsdLayerBytes`, handed over).
   */
  | { type: 'psd-layers'; id: number; file: Blob }
  /** The answer to `model-port`: the layers' port to the model worker. */
  | { type: 'model-port'; port: MessagePort }
  /** The model worker stopped: what was asked of it fails. */
  | { type: 'models-lost' }
  /** The answer to `file-ports`: a port to each file worker. */
  | { type: 'file-ports'; ports: MessagePort[] }
  /** A file worker stopped: what was asked of them fails. */
  | { type: 'files-lost' }
  /** The answer to `merge-ports`: a port to each merge worker. */
  | { type: 'merge-ports'; ports: MessagePort[] }
  /** A merge worker stopped: what was asked of them fails. */
  | { type: 'merging-lost' }
  /** Drops an item's model (removed or updated): the next use asks again. */
  | { type: 'forget-model'; item: string }
  /** Counts a node's picture as the worker has it (`histogram.ts`): replies with a CountReport. */
  | { type: 'count'; id: number; photoId: string; ask: CountAsk }
  /**
   * The photo as these steps would make it, without running them
   * (`look.ts`): replies with the picture, at the preview's size on a large
   * photo unless asked for in `full` (then at most `side` on its long side,
   * when that is given). A run that starts meanwhile makes it fail, and so
   * does a model's answer that isn't kept when no model is to be asked
   * (`keptOnly`, `MODEL_NOT_ASKED`).
   */
  | {
      type: 'look';
      id: number;
      photoId: string;
      steps: StepJob[];
      ask: {
        known?: KnownAnswers;
        keptOnly?: boolean;
        full?: boolean;
        side?: number;
        alone?: StepJob[];
      };
    }
  /** What is `seen` of that picture, in its own pixels (`part.ts`): replies with it (`PartPicture`), or null where the smaller one is all there is. */
  | {
      type: 'look-part';
      id: number;
      photoId: string;
      steps: StepJob[];
      seen: Rect;
      ask: { known?: KnownAnswers; keptOnly?: boolean };
    }
  /** No one waits for one of them any more: what is left of it isn't drawn. */
  | { type: 'look-leave'; id: number }
  /**
   * Where a healing stroke copies from (`find-source.ts`), without waiting
   * for the run in progress: replies with a `SourceFound`, or null when no
   * place round it fits.
   */
  | { type: 'find-source'; id: number; photoId: string; ask: SourceAsk }
  /**
   * The picture a trace looks at (`job`), after the run in progress:
   * replies with its RGBA bytes (`PixelBytes`, handed over), which the
   * window hands the trace worker.
   */
  | { type: 'trace-picture'; id: number; photoId: string; job: TraceJob }
  /** An installed font's bytes the worker asked for (`font`); null when the device has none. */
  | { type: 'font'; id: number; blob: Blob | null }
  /**
   * What is on the screen of the photo at 100 % and over: that part (0–1) of
   * the picture after step `key`; null while it is shown smaller.
   */
  | { type: 'seen'; photoId: string; seen: SeenPart | null }
  /** What the photo knows of answers it had, for what is asked of it before its first run. */
  | { type: 'known'; photoId: string; known: KnownAnswers }
  /** What models answered for the open photo before, by its keys, as files (`picture-file`): no model is asked again. */
  | { type: 'give-pictures'; photoId: string; files: Record<string, Blob> }
  /** What a model answered, by its key, as a file nothing is lost in: replies with it, `too large` when it would take more than `most` bytes, or null when it isn't all here. */
  | { type: 'picture-file'; id: number; key: string; most: number }
  /** Stops waiting to settle and computes at full size now. */
  | { type: 'flush'; photoId: string }
  /** Ends the run there is: what waits for it goes on. */
  | { type: 'halt'; photoId: string; revision: number }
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
  | { type: 'gate'; id: number; gate: string; input: unknown };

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

/** How far a long layer is: pieces (a model's tiles) done of all of them, and the seconds left once that can be told. */
export type StepProgress = {
  done: number;
  total: number;
  left?: number;
  /** The step at work. */
  step?: string;
};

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
  | { type: 'failed'; photoId: string; revision: number; error: string }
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
  /** What is on the screen, in the photo's own pixels (handed over), ahead of its full-size picture. */
  | { type: 'part'; photoId: string; revision: number; report: PartReport }
  /** The models' answers the photo's steps are drawn with as they are now, all of them (`drew.ts`). */
  | {
      type: 'drew';
      photoId: string;
      revision: number;
      answers: StepAnswer[];
    }
  /** A model's answer used for what is selected on a photo, or looked for there (`selecting`). */
  | { type: 'asked'; photoId: string; answer: StepAnswer }
  | { type: 'reply'; id: number; value?: unknown; error?: string }
  /** What a slow request (a trace's picture) is doing, before its reply. */
  | ({ type: 'progress'; id: number } & HowFar)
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
  /** Photos are merged: the same of the merge workers, answered with a `merge-ports` request. */
  | { type: 'merge-ports' }
  /** Text needs an installed font: the main thread answers with its bytes. */
  | { type: 'font'; id: number; name: string }
  /** A layer draws what the window only named (`elsewhere`): it sends it as it sends any, then `brought`. */
  | { type: 'bring'; id: number; kind: ElsewhereKind; key: string };
