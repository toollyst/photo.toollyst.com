import { facePoints } from '../layers/face/points';
import { modelById } from '../models/catalog';
import { modelFiles } from './files';
import type { FaceRuntime } from './protocol';

/*
 * Model worker only. Finding faces: MediaPipe Face Landmarker on the CPU, so
 * every device (browser, macOS, Windows, Linux) finds the same points. The
 * runtime comes from the CDN (its module build: a module worker has no
 * classic scripts), the model from this device's models (`modelFiles`).
 */

/** The most faces looked for in one picture. */
const MAX_FACES = 8;

type Landmark = { x: number; y: number };
type Landmarker = {
  detect(image: ImageBitmap): { faceLandmarks: Landmark[][] };
};
type Vision = {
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
};

let landmarker: Promise<Landmarker> | null = null;

async function load(runtime: FaceRuntime): Promise<Landmarker> {
  const [vision, { model, files }] = await Promise.all([
    import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ runtime.module
    ) as Promise<Vision>,
    modelFiles('faces'),
  ]);
  if (modelById(model)?.runner !== 'mediapipe-face-landmarker') {
    throw new Error(`${model} is not run here.`);
  }
  const fileset = await vision.FilesetResolver.forVisionTasks(
    runtime.wasm,
    true,
  );
  return vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: files[0], delegate: 'CPU' },
    runningMode: 'IMAGE',
    numFaces: MAX_FACES,
  });
}

/**
 * The faces in a picture: each face's kept points (`facePoints`, 0–1 of the
 * picture). The model loads (and downloads, the first time) when first asked.
 */
export async function findFaces(
  image: ImageBitmap,
  runtime: FaceRuntime,
): Promise<number[][]> {
  landmarker ??= load(runtime).catch((error: unknown) => {
    // Let the next try load it again, e.g. once the connection is back.
    landmarker = null;
    throw error;
  });
  const { faceLandmarks } = (await landmarker).detect(image);
  return faceLandmarks.map(facePoints);
}

/** Lets the face model go: it was removed or updated. */
export function forgetFaces() {
  landmarker = null;
}
