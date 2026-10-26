import { facePoints } from '../layers/face/points';
import { type ModelRunner, modelById } from '../models/catalog';
import { distinctFaces, faceTiles, fromTile, wholeInTile } from './face-tiles';
import { modelFiles } from './files';
import { loadedModels, mediapipeFootprint } from './held';
import type { FaceRuntime } from './protocol';

/*
 * Model worker only. Finding faces: MediaPipe Face Landmarker on the CPU, so
 * every device (browser, macOS, Windows, Linux) finds the same points. The
 * runtime comes from the CDN, the model from this device's models
 * (`modelFiles`).
 */

/**
 * Whether this worker runs classic scripts. Asked for as a module, it may
 * still be classic: the bundler starts its workers that way. MediaPipe loads
 * its WASM glue to suit: by `importScripts` here, by `import` in a module
 * worker, where `importScripts` throws.
 */
function classicWorker(): boolean {
  try {
    (self as unknown as { importScripts(): void }).importScripts();
    return true;
  } catch {
    return false;
  }
}

/**
 * How many faces one look may find: all of them. MediaPipe takes a most
 * (`numFaces`, any whole number; one when left out) and its face detector
 * (BlazeFace short range) has 896 anchors, so no look finds more than 896:
 * asking for that many is asking for every face it sees. Small faces are
 * looked for again in squares (`smallFaces`), each look as many.
 */
const EVERY_FACE = 896;

export type Landmark = { x: number; y: number };
type Landmarker = {
  detect(image: ImageBitmap | OffscreenCanvas): {
    faceLandmarks: Landmark[][];
  };
  close?(): void;
};
/** What the vision tasks this worker uses take and give. */
export type Vision = {
  FilesetResolver: {
    forVisionTasks(base: string, useModule: boolean): Promise<unknown>;
  };
  FaceLandmarker: {
    createFromOptions(
      fileset: unknown,
      options: {
        baseOptions: { modelAssetBuffer: Uint8Array; delegate: 'CPU' };
        runningMode: 'IMAGE';
        numFaces: number;
      },
    ): Promise<Landmarker>;
  };
  PoseLandmarker: {
    createFromOptions(
      fileset: unknown,
      options: {
        baseOptions: { modelAssetBuffer: Uint8Array; delegate: 'CPU' };
        runningMode: 'IMAGE';
        numPoses: number;
      },
    ): Promise<PoseLandmarker>;
  };
  ImageSegmenter: {
    createFromOptions(
      fileset: unknown,
      options: {
        baseOptions: { modelAssetBuffer: Uint8Array; delegate: 'CPU' };
        runningMode: 'IMAGE';
        outputCategoryMask: false;
        outputConfidenceMasks: true;
      },
    ): Promise<Segmenter>;
  };
};

export type PoseLandmarker = {
  detect(image: ImageBitmap | OffscreenCanvas): { landmarks: Landmark[][] };
  close?(): void;
};

/** A mask MediaPipe gives: its size and numbers (0–1). */
export type SegmenterMask = {
  width: number;
  height: number;
  getAsFloat32Array(): Float32Array;
  close(): void;
};

export type Segmenter = {
  segment(image: ImageBitmap | OffscreenCanvas): {
    confidenceMasks?: SegmenterMask[];
    close(): void;
  };
  close?(): void;
};

/**
 * Runs `work` with the item's MediaPipe task, made by `make` from its model
 * unless it is loaded: kept while it is used, counted in the memory budget,
 * let go after a while unused (`held.ts`).
 */
export function withTask<T extends { close?(): void }, R>(
  item: string,
  runner: ModelRunner,
  runtime: FaceRuntime,
  make: (vision: Vision, fileset: unknown, model: Uint8Array) => Promise<T>,
  work: (task: T) => Promise<R> | R,
): Promise<R> {
  return loadedModels.use(
    `${item}#0`,
    async (expect) => {
      const [{ vision, fileset }, { model, files }] = await Promise.all([
        visionTasks(runtime),
        modelFiles(item),
      ]);
      if (modelById(model)?.runner !== runner) {
        throw new Error(`${model} is not run here.`);
      }
      expect(mediapipeFootprint(files[0].byteLength));
      const task = await make(vision, fileset, files[0]);
      return { value: task, release: () => task.close?.() };
    },
    work,
  );
}

/** MediaPipe Tasks Vision, loaded once from `runtime` (the app's CDN config). */
let visionModule: Promise<Vision> | null = null;

/** The runtime's module, with its WASM fileset for this worker. */
export async function visionTasks(runtime: FaceRuntime) {
  visionModule ??= (
    import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ runtime.module
    ) as Promise<Vision>
  ).catch((error: unknown) => {
    visionModule = null;
    throw error;
  });
  const loaded = await visionModule;
  return {
    vision: loaded,
    fileset: await loaded.FilesetResolver.forVisionTasks(
      runtime.wasm,
      !classicWorker(),
    ),
  };
}

/**
 * Every face in a picture, each as the model's 478 points (0–1 of the
 * picture). The model loads (and downloads, the first time) when first asked.
 */
export async function faceLandmarks(
  image: ImageBitmap | OffscreenCanvas,
  runtime: FaceRuntime,
): Promise<Landmark[][]> {
  return withTask(
    'faces',
    'mediapipe-face-landmarker',
    runtime,
    (vision, fileset, model) =>
      vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: model, delegate: 'CPU' },
        runningMode: 'IMAGE',
        numFaces: EVERY_FACE,
      }),
    (model) => {
      const { faceLandmarks } = model.detect(image);
      return faceLandmarks.length ? faceLandmarks : smallFaces(model, image);
    },
  );
}

/**
 * The faces in a picture: each face's kept points (`facePoints`, 0–1 of the
 * picture).
 */
export async function findFaces(
  image: ImageBitmap,
  runtime: FaceRuntime,
): Promise<number[][]> {
  return (await faceLandmarks(image, runtime)).map(facePoints);
}

/**
 * Faces too small for the model to see in the whole picture, found in
 * overlapping squares of it (`face-tiles.ts`); points 0–1 of the picture.
 */
function smallFaces(
  model: Landmarker,
  image: ImageBitmap | OffscreenCanvas,
): Landmark[][] {
  const { width, height } = image;
  const found: Landmark[][] = [];
  for (const tile of faceTiles(width, height)) {
    const square = new OffscreenCanvas(tile.side, tile.side);
    square
      .getContext('2d')
      ?.drawImage(
        image,
        tile.x,
        tile.y,
        tile.side,
        tile.side,
        0,
        0,
        tile.side,
        tile.side,
      );
    for (const face of model.detect(square).faceLandmarks) {
      if (wholeInTile(face, tile, width, height)) {
        found.push(fromTile(face, tile, width, height));
      }
    }
    square.width = 0;
  }
  return distinctFaces(found);
}
