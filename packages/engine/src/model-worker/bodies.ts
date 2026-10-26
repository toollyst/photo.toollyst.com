import { BODY_POINT_COUNT } from '../layers/body/points';
import { type PoseLandmarker, withTask } from './faces';
import type { FaceRuntime } from './protocol';

/*
 * Model worker only. Finding bodies: MediaPipe Pose Landmarker on the CPU,
 * so every device finds the same points. The runtime comes from the CDN,
 * the model from this device's models (`withTask`).
 */

/**
 * How many bodies one look may find: all of them. MediaPipe takes a most
 * (`numPoses`, any whole number; one when left out) and its pose detector
 * has 2254 anchors, so it finds no more than that: asking for that many is
 * asking for every body it sees.
 */
const EVERY_BODY = 2254;

/**
 * The bodies in a picture: each body's 33 points, x then y (0–1 of the
 * picture, out of it where the model reckons a joint is). The model loads
 * (and downloads, the first time) when first asked.
 */
export async function findBodies(
  image: ImageBitmap,
  runtime: FaceRuntime,
): Promise<number[][]> {
  const { landmarks } = await withTask(
    'bodies',
    'mediapipe-pose-landmarker',
    runtime,
    (vision, fileset, model): Promise<PoseLandmarker> =>
      vision.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: model, delegate: 'CPU' },
        runningMode: 'IMAGE',
        numPoses: EVERY_BODY,
      }),
    (model) => model.detect(image),
  );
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
