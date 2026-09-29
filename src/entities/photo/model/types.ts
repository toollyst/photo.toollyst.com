import type { ToolParams } from '@/src/entities/tool/@x/photo';
import type { ImageAsset } from '@/src/shared/lib/image';

/** One tool applied to a photo. Only the recipe; results live in the store. */
export type Step = {
  id: string;
  toolId: string;
  params: ToolParams;
  enabled: boolean;
};

export type Selection =
  | { kind: 'source' }
  | { kind: 'output' }
  | { kind: 'step'; stepId: string };

export type StepResult = {
  asset: ImageAsset;
  /** The step was bypassed or failed, so it hands its input through. */
  passthrough: boolean;
  summary: string;
  error?: string;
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

export type PhotoResults = Record<string, StepResult>;

export type PhotoNode =
  | { kind: 'source'; asset: ImageAsset; input: null }
  | { kind: 'output'; asset: ImageAsset; input: ImageAsset | null }
  | {
      kind: 'step';
      index: number;
      step: Step;
      asset: ImageAsset;
      input: ImageAsset;
      result?: StepResult;
    };
