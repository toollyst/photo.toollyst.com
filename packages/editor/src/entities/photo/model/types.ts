import type {
  DocumentReport,
  FrameKey,
  Knobs,
  ToolRequest,
} from '@photo/engine';
import type { ImageAsset } from '../../../shared/lib/image';

/** One tool applied to a photo: the tool's filled-in form. Results live in the store. */
export type Step = ToolRequest & {
  id: string;
  enabled: boolean;
  /** Set when the step belongs to a group (an applied preset). Group members are always next to each other. */
  groupId?: string;
  /** Fields pinned for Quick view, from a recipe or pinned in Settings. */
  knobs?: Knobs;
  /** Kept where it is: not picked, moved or nudged on the canvas. */
  locked?: boolean;
};

/**
 * Steps applied together, such as a preset. Shown as one row that expands;
 * rendered as the plain steps inside it.
 */
export type StepGroup = {
  id: string;
  name: string;
  /** The recipe it came from, built in or saved, e.g. for its icon. */
  presetId?: string;
  /** A tool that came with companion layers, e.g. its date stamp as a text layer. */
  toolId?: string;
  /** Put there by Quick view: picking another recipe there replaces it. */
  quick?: boolean;
  /** 0–100: how much of a look its steps give. Absent is full. */
  strength?: number;
  /** Off bypasses every step in the group. */
  enabled: boolean;
  /**
   * A layer, as in Photoshop: a board its other steps draw on, apart from the
   * photo. Its first step is a `layer:board` step holding the board's
   * opacity, blend mode and mask.
   */
  board?: boolean;
  /**
   * A layer of tools (an adjustment layer): its board starts as the picture
   * below rather than see-through, so its tools change everything under it.
   */
  adjusts?: boolean;
  /** The group this one sits in, e.g. the recipe a layer belongs to. */
  parentId?: string;
  /** Everything in it is locked. */
  locked?: boolean;
};

export type Selection =
  | { kind: 'source' }
  | { kind: 'output' }
  | { kind: 'step'; stepId: string }
  | { kind: 'group'; groupId: string };

export type StepResult = {
  width: number;
  height: number;
  thumbUrl: string;
  /** The step was bypassed or failed, so it hands its input through. */
  passthrough: boolean;
  summary: string;
  error?: string;
  /** Identifies these pixels; changes whenever the step's result does. */
  chain: string;
};

export type Photo = {
  id: string;
  name: string;
  source: ImageAsset;
  steps: Step[];
  groups: Record<string, StepGroup>;
  selection: Selection;
  createdAt: number;
  updatedAt: number;
  /** Output restored from browser storage, shown until the steps rerun. */
  savedOutput?: ImageAsset;
};

export type PipelineSnapshot = {
  steps: Step[];
  groups: Record<string, StepGroup>;
  selection: Selection;
};

export type HistoryEntry = {
  label: string;
  before: PipelineSnapshot;
  after: PipelineSnapshot;
  /** Edits with the same key close together merge into one undo step. */
  key?: string;
  at: number;
};

/** A large photo's step, computed on a smaller copy while its full-size result is pending. */
export type StepPreview = {
  chain: string;
  /** The full-size result's size, estimated. */
  width: number;
  height: number;
};

export type PhotoResults = {
  steps: Record<string, StepResult>;
  /** Steps whose preview is newer than their result, by step id. */
  previews?: Record<string, StepPreview>;
  /** The encoded output. `null` when the steps change nothing, so it is the source. */
  output?: ImageAsset | null;
  /** Something to tell the user about the output, e.g. a missed target size. */
  note?: string;
  /** Separate files when the output is split, e.g. carousel slides. */
  tiles?: ImageAsset[];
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
  /** Set for the source, which is shown straight from its file. */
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
