import { renderEngine } from '@photo/engine';

import { cdnConfig } from '../config/cdn';

/*
 * Finding faces: MediaPipe Face Landmarker, run in the engine's model worker
 * so the window never waits on it. The runtime comes from the CDN, the model
 * from this device's models (the engine asks `provideModelsToEngine`).
 */

/**
 * The faces in a picture (handed over: the caller no longer has it): each
 * face's kept points (`facePoints`, 0–1 of the picture). The model loads
 * (and downloads, the first time) when first asked.
 */
export const findFaces = (image: ImageBitmap): Promise<number[][]> =>
  renderEngine.findFaces(image, cdnConfig.mediapipe);
