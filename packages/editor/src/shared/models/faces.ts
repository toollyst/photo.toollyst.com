import { facePoints } from '@photo/engine';

import { cdnConfig } from '../config/cdn';
import { modelFor } from './keep';

/*
 * Finding faces: MediaPipe Face Landmarker on the CPU, so every device
 * (browser, macOS, Windows, Linux) finds the same points. The runtime comes
 * from the CDN, the model from this device's models (`modelFor`).
 */

/** The most faces looked for in one picture. */
const MAX_FACES = 8;

type Landmark = { x: number; y: number };
type Landmarker = {
  detect(image: ImageBitmap): { faceLandmarks: Landmark[][] };
};
type Vision = {
  FilesetResolver: { forVisionTasks(base: string): Promise<unknown> };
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

async function load(): Promise<Landmarker> {
  const [vision, { model, bytes }] = await Promise.all([
    import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ cdnConfig.mediapipe
        .module
    ) as Promise<Vision>,
    modelFor('faces'),
  ]);
  if (model.runner !== 'mediapipe-face-landmarker') {
    throw new Error(`${model.model} is not run here.`);
  }
  const fileset = await vision.FilesetResolver.forVisionTasks(
    cdnConfig.mediapipe.wasm,
  );
  return vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: bytes[0], delegate: 'CPU' },
    runningMode: 'IMAGE',
    numFaces: MAX_FACES,
  });
}

/**
 * The faces in a picture: each face's kept points (`facePoints`, 0–1 of the
 * picture). The model loads (and downloads, the first time) when first asked.
 */
export async function findFaces(image: ImageBitmap): Promise<number[][]> {
  landmarker ??= load().catch((error: unknown) => {
    // Let the next try load it again, e.g. once the connection is back.
    landmarker = null;
    throw error;
  });
  const { faceLandmarks } = (await landmarker).detect(image);
  return faceLandmarks.map(facePoints);
}
