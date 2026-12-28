import { type FoundFace, renderEngine } from '@photo/engine';

import { cdnConfig } from '../config/cdn';
import { provideModelsToEngine } from './keep';

/*
 * Finding faces and bodies: MediaPipe Face and Pose Landmarker, run in the
 * engine's model worker so the window never waits on them. The runtime comes from the CDN, the model
 * from this device's models (the engine asks `provideModelsToEngine`).
 */

/**
 * The faces in a picture (handed over: the caller no longer has it): each
 * face's kept points (`facePoints`, 0–1 of the picture). The model loads
 * (and downloads, the first time) when first asked.
 */
export const findFaces = (image: ImageBitmap): Promise<number[][]> => {
  // Home finds faces before any photo is open.
  provideModelsToEngine();
  return renderEngine.findFaces(image, cdnConfig.mediapipe);
};

/**
 * Who the faces in a picture are (handed over): each face's box (0–1 of
 * the picture) and the face recognition model's vector, to tell whether
 * two are one person. Faces too small to tell are left out.
 */
export const findIdentities = (image: ImageBitmap): Promise<FoundFace[]> => {
  // Home finds faces before any photo is open.
  provideModelsToEngine();
  return renderEngine.findIdentities(image, cdnConfig.mediapipe);
};

/**
 * The bodies in a picture (handed over: the caller no longer has it): each
 * body's 33 points (0–1 of the picture), found by MediaPipe Pose
 * Landmarker in the model worker. The model loads (and downloads, the first
 * time) when first asked.
 */
export const findBodies = (image: ImageBitmap): Promise<number[][]> => {
  // Home finds faces before any photo is open.
  provideModelsToEngine();
  return renderEngine.findBodies(image, cdnConfig.mediapipe);
};
