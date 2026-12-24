import type {
  DocumentLayout,
  DocumentLibrary,
  DocumentVariables,
  LayerComp,
  PhotoDocument,
  PhotoInfo,
  SavedChannel,
  Selection,
  Snapshot,
  Step,
  StepGroup,
} from '@photo/doc';
import type { Area, DocumentReport, FrameKey } from '@photo/engine';
import type { ImageAsset } from '../../../shared/lib/image';

// What is done to a photo (its steps, groups and selection) is the document
// of @photo/doc; the photo adds its file and its results.
export type { Selection, Step, StepGroup };

export type StepResult = {
  width: number;
  height: number;
  thumbUrl: string;
  /** The step was bypassed or failed, so it hands its input through. */
  passthrough: boolean;
  summary: string;
  /** Identifies these pixels; changes whenever the step's result does. */
  chain: string;
  /** Its full-size pixels are being made again (`StepReport.pending`): its preview is shown meanwhile. */
  pending?: true;
};

export type Photo = {
  id: string;
  name: string;
  source: ImageAsset;
  /**
   * Bits a sample of the file it opened from, when more than 8: a 16-bit
   * PNG, TIFF or Photoshop file, a 32-bit float TIFF, an OpenEXR (16 for
   * half floats). The 8-bit engine draws `source`, that file in 8 bits;
   * the 32-bit engine reads the file again at these bits, and saves at
   * them where the output asks for Auto (docs/high-bit-pipeline.md, P2).
   */
  sourceBits?: number;
  /**
   * Its file has light brighter than white (a gain map's, a float file's),
   * and is read with it: an HDR photo. Set when the file is opened. One of
   * a work or project from before it was read has none: its light stays cut
   * at white, as it was edited.
   */
  sourceHdr?: true;
  steps: Step[];
  groups: Record<string, StepGroup>;
  selection: Selection;
  /** The area selected on the picture, if any (`PhotoDocument.area`). */
  area?: Area;
  /** Selections saved by name (`PhotoDocument.channels`). */
  channels?: SavedChannel[];
  /** Swatches and named text styles (`PhotoDocument.library`). */
  library?: DocumentLibrary;
  /** Guides, grid, units and resolution (`PhotoDocument.layout`). */
  layout?: DocumentLayout;
  /** Layer comps (`PhotoDocument.comps`). */
  comps?: LayerComp[];
  /** Variables and data sets (`PhotoDocument.variables`). */
  variables?: DocumentVariables;
  createdAt: number;
  updatedAt: number;
  /** Output restored from browser storage, shown until the steps rerun. */
  savedOutput?: ImageAsset;
  /**
   * How it ended up last time (a Recent work's picture),
   * shown until its first calculation is done, so it never builds up step
   * by step on screen.
   */
  firstLook?: FirstLook;
  /**
   * What the person says about it (stars, flag, label, keywords, title …),
   * kept with its work and project file; unset when nothing was said yet.
   */
  info?: PhotoInfo;
  /** Its named moments to go back to; unset when there are none known. */
  snapshots?: Snapshot[];
};

/** A picture of a photo's result, by address; `owned` URLs are the photo's to let go of. */
export type FirstLook = {
  url: string;
  width: number;
  height: number;
  owned: boolean;
};

export type PipelineSnapshot = PhotoDocument;

export type HistoryEntry = {
  label: string;
  before: PipelineSnapshot;
  after: PipelineSnapshot;
  /** Edits with the same key close together merge into one undo step. */
  key?: string;
  at: number;
  /** Who made it and what they said, when an agent did. */
  note?: EditNote;
};

/** An agent's words on an edit: who, the tool it called and what it told the person. */
export type EditNote = { by?: string; tool?: string; say?: string };

/** A large photo's step, computed on a smaller copy while its full-size result is pending. */
export type StepPreview = {
  chain: string;
  /** The full-size result's size, estimated. */
  width: number;
  height: number;
};

/** One file of an output cut in pieces; an artboard's is named. */
export type TileAsset = ImageAsset & { name?: string };

export type PhotoResults = {
  steps: Record<string, StepResult>;
  /** Steps whose preview is newer than their result, by step id. */
  previews?: Record<string, StepPreview>;
  /** The encoded output. `null` when the steps change nothing, so it is the source. */
  output?: ImageAsset | null;
  /**
   * Why the last run failed as a whole (its file couldn't be made): what is
   * here is of the edits before it. Unset once a run is done.
   */
  failed?: string;
  /**
   * The steps the last run couldn't draw, by id, and why (as the worker says
   * it, in English): the output is without them.
   */
  undrawn?: Record<string, string>;
  /** Something to tell the user about the output, e.g. a missed target size. */
  note?: string;
  /** Why no file could be made of it (`output` is null): an AVIF whose encoder couldn't be downloaded. In English. */
  unmade?: string;
  /** An HDR photo's: it has light past white as it is now. */
  light?: true;
  /** Separate files when the output is split (carousel slides) or has artboards. */
  tiles?: TileAsset[];
  /** The output saved as a PDF, when a step asks for one. */
  document?: DocumentReport;
};

/**
 * Pixels the canvas can show. The source has a URL; step results live in the
 * render worker and are fetched by key.
 */
export type Frame = {
  key: FrameKey;
  width: number;
  height: number;
  thumbUrl: string;
  /** Set for an 8-bit source, which is shown straight from its file. */
  url?: string;
  /** Changes with the pixels, so views know to fetch them again. */
  version: string;
  /** A step's preview: fetched with `preview` until its full-size result is ready. */
  preview?: boolean;
};

export type PhotoNode =
  | { kind: 'source'; frame: Frame; input: null }
  | { kind: 'output'; asset: ImageAsset; input: Frame | null }
  | {
      kind: 'step';
      index: number;
      step: Step;
      frame: Frame;
      input: Frame;
      result?: StepResult;
    }
  | {
      kind: 'group';
      group: StepGroup;
      /** Index of the first and last step in the group. */
      start: number;
      end: number;
      frame: Frame;
      input: Frame;
    };
