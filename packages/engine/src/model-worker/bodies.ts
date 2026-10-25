import { BODY_POINT_COUNT } from '../layers/body/points';
import { modelById } from '../models/catalog';
import { type PoseLandmarker, visionTasks } from './faces';
import { modelFiles } from './files';
import type { FaceRuntime } from './protocol';

/*
 * Model worker only. Finding bodies: MediaPipe Pose Landmarker on the CPU,
 * so every device finds the same points. The runtime comes from the CDN,
 * the model from this device's models (`modelFiles`).
 */

/**
 * How many bodies one look may find: all of them. MediaPipe takes a most
 * (`numPoses`, any whole number; one when left out) and its pose detector
 * has 2254 anchors, so it finds no more than that: asking for that many is
 * asking for every body it sees.
 */
const EVERY_BODY = 2254;

let landmarker: Promise<PoseLandmarker> | null = null;

async function load(runtime: FaceRuntime): Promise<PoseLandmarker> {
  const [{ vision, fileset }, { model, files }] = await Promise.all([
    visionTasks(runtime),
    modelFiles('bodies'),
  ]);
  if (modelById(model)?.runner !== 'mediapipe-pose-landmarker') {
    throw new Error(`${model} is not run here.`);
  }
  return vision.PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: files[0], delegate: 'CPU' },
    runningMode: 'IMAGE',
    numPoses: EVERY_BODY,
  });
}

/**
 * The bodies in a picture: each body's 33 points, x then y (0–1 of the
 * picture, out of it where the model reckons a joint is). The model loads
 * (and downloads, the first time) when first asked.
 */
export async function findBodies(
  image: ImageBitmap,
  runtime: FaceRuntime,
): Promise<number[][]> {
  landmarker ??= load(runtime).catch((error: unknown) => {
    landmarker = null;
    throw error;
  });
  const { landmarks } = (await landmarker).detect(image);
  return landmarks
    .filter((body) => body.length >= BODY_POINT_COUNT)
    .map((body) =>
      body
        .slice(0, BODY_POINT_COUNT)
        .flatMap(({ x, y }) => [
          Math.round(x * 10000) / 10000,
          Math.round(y * 10000) / 10000,
        ]),
    );
}

/** Lets the pose model go: it was removed or updated. */
export function forgetBodies() {
  landmarker = null;
}
