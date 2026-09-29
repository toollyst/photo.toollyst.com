import type { FrameKey, ToolRequest } from '@photo/engine';
import type { ImageAsset } from '@/src/shared/lib/image';

/** One tool applied to a photo: the tool's filled-in form. Results live in the store. */
export type Step = ToolRequest & {
  id: string;
  enabled: boolean;
};

export type Selection =
  | { kind: 'source' }
  | { kind: 'output' }
  | { kind: 'step'; stepId: string };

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
  selection: Selection;
  createdAt: number;
  updatedAt: number;
  /** Output restored from browser storage, shown until the steps rerun. */
  savedOutput?: ImageAsset;
};

export type PipelineSnapshot = { steps: Step[]; selection: Selection };

export type HistoryEntry = {
  label: string;
  before: PipelineSnapshot;
  after: PipelineSnapshot;
  /** Edits with the same key close together merge into one undo step. */
  key?: string;
  at: number;
};

export type PhotoResults = {
  steps: Record<string, StepResult>;
  /** The encoded output. `null` when the steps change nothing, so it is the source. */
  output?: ImageAsset | null;
  /** Something to tell the user about the output, e.g. a missed target size. */
  note?: string;
  /** Separate files when the output is split, e.g. carousel slides. */
  tiles?: ImageAsset[];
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
    };
