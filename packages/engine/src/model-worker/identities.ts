import {
  alignFace,
  FACE_INPUT,
  fivePoints,
  unitVector,
} from '../layers/face/identity';
import { faceBox } from '../layers/face/points';
import { findFaces } from './faces';
import { runModel } from './onnx';
import type { FaceRuntime, FoundFace } from './protocol';

/*
 * Model worker only. Who is in a picture, as Lightroom's People view finds
 * them: its faces (MediaPipe Face Landmarker, as `findFaces`), each set in
 * the face recognition model's square by its eyes, nose and mouth and
 * given its vector (SFace, item `identity`). Faces too small to tell
 * apart are left out.
 */

/** A face smaller than this (its box's longer side, in pixels) is left out. */
const SMALLEST = 24;

export async function findIdentities(
  image: ImageBitmap,
  runtime: FaceRuntime,
): Promise<FoundFace[]> {
  const { width, height } = image;
  const faces = await findFaces(image, runtime);
  if (!faces.length) return [];
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No 2D canvas to read faces on.');
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, width, height).data;
  canvas.width = 0;
  const found: FoundFace[] = [];
  for (const points of faces) {
    const box = faceBox(points);
    if (Math.max(box.width * width, box.height * height) < SMALLEST) continue;
    const five = fivePoints(points, width, height);
    if (!five) continue;
    const input = alignFace(pixels, width, height, five);
    const outputs = await runModel('identity', 0, {
      data: { data: input, dims: [1, 3, FACE_INPUT, FACE_INPUT] },
    });
    const [vector] = Object.values(outputs);
    if (!vector || vector.type === 'int64') continue;
    found.push({ box, points, vector: unitVector(vector.data) });
  }
  return found;
}
