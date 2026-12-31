import { importCode } from '../core/import-code';
import { facePoints } from '../layers/face/points';
import { type ModelRunner, modelById } from '../models/catalog';
import {
  distinctFaces,
  faceTiles,
  fromTile,
  isFilled,
  wholeInTile,
} from './face-tiles';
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
  visionModule ??= (importCode(runtime.module) as Promise<Vision>).catch(
    (error: unknown) => {
      visionModule = null;
      throw error;
    },
  );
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
      const all = smallFaces(model, image, faceLandmarks);
      return all.length ? all : turnedFaces(model, image);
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
 * The faces the model saw in the whole picture (`large`), and those too
 * small for it there, found in overlapping squares of it (`face-tiles.ts`):
 * of a row of people it sees the nearest at first. Points 0–1 of the picture.
 */
function smallFaces(
  model: Landmarker,
  image: ImageBitmap | OffscreenCanvas,
  large: Landmark[][],
): Landmark[][] {
  const { width, height } = image;
  const found = [...large];
  for (const tile of faceTiles(width, height)) {
    if (isFilled(tile, large, width, height)) continue;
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

/** Clockwise quarter turns a picture lying on its side, or upside down, is looked at after. */
const TURNS = [1, 3, 2] as const;

/** Where a place of a picture turned so was before, 0–1. */
export function turnedBack(
  { x, y }: Landmark,
  quarters: (typeof TURNS)[number],
): Landmark {
  if (quarters === 1) return { x: y, y: 1 - x };
  if (quarters === 3) return { x: 1 - y, y: x };
  return { x: 1 - x, y: 1 - y };
}

/** Faces lying down, which the model doesn't see: those of the first turn that shows any. */
function turnedFaces(
  model: Landmarker,
  image: ImageBitmap | OffscreenCanvas,
): Landmark[][] {
  const { width, height } = image;
  for (const quarters of TURNS) {
    const [w, h] = quarters === 2 ? [width, height] : [height, width];
    const turned = new OffscreenCanvas(w, h);
    const context = turned.getContext('2d');
    context?.translate(w / 2, h / 2);
    context?.rotate((quarters * Math.PI) / 2);
    context?.drawImage(image, -width / 2, -height / 2);
    const { faceLandmarks } = model.detect(turned);
    turned.width = 0;
    if (faceLandmarks.length) {
      return faceLandmarks.map((face) =>
        face.map((point) => turnedBack(point, quarters)),
      );
    }
  }
  return [];
}
