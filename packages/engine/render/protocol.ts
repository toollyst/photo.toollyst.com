import type { LayerData, Size } from '../core/types';
import type { CanvasLimit } from './canvas';

/** What the device allows, measured on the main thread and sent when the worker starts. */
export type EngineConfig = {
  canvas: CanvasLimit;
  /** Bytes of pixels the worker keeps before it lets the least recently used go. */
  memory: number;
};

/** A photo as the engine opened it. */
export type SourceInfo = Size & {
  thumb: Blob;
  /** Set when the photo was too large for this device and opened scaled down. */
  original?: Size;
  /** The scaled-down photo as a file, used in place of the original from then on. */
  file?: Blob;
};

/** One step as the worker sees it: an ordered list of layers. */
export type StepJob = { id: string; enabled: boolean; layers: LayerData[] };

export type StepReport = {
  stepId: string;
  /** Changes whenever the step's pixels do, so unchanged steps can be skipped. */
  chain: string;
  width: number;
  height: number;
  thumb: Blob;
  /** The step handed its input through (bypassed or failed). */
  passthrough: boolean;
  error?: string;
};

/** One file of a split output. */
export type TileReport = {
  blob: Blob;
  width: number;
  height: number;
  thumb: Blob;
};

export type OutputReport = {
  /** `null` when nothing changed, so the source file is the output. */
  blob: Blob | null;
  width: number;
  height: number;
  thumb: Blob | null;
  /** Something the user should know, e.g. a target size that wasn't reached. */
  note?: string;
  /** Separate files when a `split` layer cuts the output; empty otherwise. */
  tiles: TileReport[];
  /** The output as a PDF when a `pdf` layer asks for one. */
  document?: DocumentReport;
};

export type DocumentReport = { blob: Blob; pages: number };

/** A node whose pixels can be fetched: the source or a step. */
export type FrameKey = 'source' | (string & {});

export type WorkerRequest =
  | { type: 'config'; config: EngineConfig }
  /** Replies with a SourceInfo when `id` is set. */
  | { type: 'open'; id?: number; photoId: string; blob: Blob }
  | { type: 'run'; photoId: string; revision: number; steps: StepJob[] }
  | {
      type: 'frame';
      id: number;
      photoId: string;
      key: FrameKey;
      /** Scale down to this many pixels on the long side, e.g. for the screen. */
      maxSide?: number;
    }
  | {
      type: 'export';
      id: number;
      photoId: string;
      key: FrameKey;
      format: string;
      quality: number;
    }
  | { type: 'drop'; photoId: string };

export type WorkerMessage =
  | { type: 'step'; photoId: string; revision: number; report: StepReport }
  | { type: 'output'; photoId: string; revision: number; report: OutputReport }
  | { type: 'failed'; photoId: string; revision: number; error: string }
  | { type: 'status'; photoId: string; revision: number; message: string }
  | { type: 'reply'; id: number; value?: unknown; error?: string };
