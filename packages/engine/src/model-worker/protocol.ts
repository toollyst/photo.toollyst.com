import type { ModelAbilities } from '../models/catalog';

/*
 * Messages of the model worker: the thread that runs the models (ONNX
 * Runtime, MediaPipe), so a model running for seconds never holds up the
 * window or the render worker. The render worker's layers reach it over a
 * port of their own (`ModelPortRequest`); the window asks it for faces and
 * hands it models' files.
 */

/**
 * A tensor as it crosses threads: its numbers and its shape. Most are
 * floats; a graph may take whole numbers (`int64`, as labels).
 */
export type TensorData =
  | { data: Float32Array; dims: readonly number[]; type?: 'float32' }
  | { data: BigInt64Array; dims: readonly number[]; type: 'int64' };

/** A face a picture has, as the face recognition model sees it. */
export type FoundFace = {
  /** Its box, 0–1 of the picture. */
  box: { x: number; y: number; width: number; height: number };
  /** Its kept points (`facePoints`), 0–1 of the picture. */
  points: number[];
  /** Its direction (`FACE_VECTOR_LENGTH` numbers, length 1). */
  vector: number[];
};

/** Where MediaPipe Tasks Vision loads from (the app's CDN config). */
export type FaceRuntime = { module: string; wasm: string };

/** The render worker asks, over its port. */
export type ModelPortRequest =
  /** Loads the item's model (its `file`th graph) and says what it takes. */
  | { id: number; type: 'open'; item: string; file: number }
  /**
   * Runs the item's loaded model on these inputs. `patient`: it takes
   * seconds nobody waits on alone, and rests while a hand moves a value
   * (`gpu-line.ts`).
   */
  | {
      id: number;
      type: 'run';
      item: string;
      file: number;
      feeds: Record<string, TensorData>;
      patient: boolean;
    }
  /** The text of the item's `file`th file: a list its graphs go by. */
  | { id: number; type: 'text'; item: string; file: number }
  /** Which model the item runs with on this device, by id. */
  | { id: number; type: 'model-of'; item: string }
  /** The people in a picture (transferred): `PeopleFound`. */
  | { id: number; type: 'people'; image: ImageBitmap }
  /**
   * The memory budget is short: let go of idle models, the least recently
   * used first, until about `bytes` come back (`held.ts`).
   */
  | { id: number; type: 'make-room'; bytes: number }
  /** A hand moves a value on the screen now: said as it does, not answered. */
  | { type: 'hand'; drawn?: boolean };

/** The model worker answers, over the same port. */
export type ModelPortReply = { id: number; value?: unknown; error?: string };

/**
 * The model worker tells, over the same port, unasked: what its loaded
 * models hold, and what letting go of the idle ones would give back
 * (`ModelsHeld`). It counts in the render worker's memory budget.
 */
export type ModelPortNote = { type: 'held'; bytes: number; idle: number };

/** Which of a model's files the model worker asks for: all, none (only which model), or the `n`th graph and its weights. */
export type ModelFiles = 'all' | 'none' | number;

/** What a loaded model takes and gives, by name. */
export type OpenedModel = {
  model: string;
  inputNames: readonly string[];
  outputNames: readonly string[];
};

/** The window tells the model worker. */
export type ModelWorkerRequest =
  /** A port the render worker's layers ask on. */
  | { type: 'port'; port: MessagePort }
  /** The answer to a `model` message: the files (null: not asked for), read by the worker, or why not. */
  | {
      type: 'model';
      id: number;
      model?: string;
      files?: (Blob | null)[];
      error?: string;
    }
  /** The item's model was removed or updated: the next use loads again. */
  | { type: 'forget-model'; item: string }
  /** The faces in a picture (transferred), each face's kept points. */
  | { type: 'faces'; id: number; image: ImageBitmap; runtime: FaceRuntime }
  /** The bodies in a picture (transferred), each body's 33 points. */
  | { type: 'bodies'; id: number; image: ImageBitmap; runtime: FaceRuntime }
  /** The people in a picture (transferred): `PeopleFound`. */
  | { type: 'people'; id: number; image: ImageBitmap }
  /** Who is in a picture (transferred): each face's box and vector. */
  | {
      type: 'identities';
      id: number;
      image: ImageBitmap;
      runtime: FaceRuntime;
    }
  /** What pictures (transferred) show: each one's numbers (`closeness.ts`), in their order. */
  | { type: 'looks'; id: number; images: ImageBitmap[] }
  /** What words say, as numbers to compare with those. */
  | { type: 'words'; id: number; words: string }
  /** Where MediaPipe loads from, for what the render worker's layers ask. */
  | { type: 'runtime'; mediapipe: FaceRuntime };

/** The model worker tells the window. */
export type ModelWorkerMessage =
  | { type: 'reply'; id: number; value?: unknown; error?: string }
  /**
   * A model needs an item's files: the window, which keeps the models,
   * answers with a `model` request. `can` is what this worker can run;
   * `files`, which of them it needs.
   */
  | {
      type: 'model';
      id: number;
      item: string;
      can: ModelAbilities;
      files: ModelFiles;
    };
