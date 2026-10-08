import type { FrameKey, Size } from '@photo/engine';
import { isStepOn, stepZone } from '@photo/engine-director';

import { inputAt } from '../model/selectors';
import { usePhotoStore } from '../model/store';
import type { Photo } from '../model/types';

/**
 * The picture a photo's layers draw on, in pixels: after its crops and
 * resizes (a preview's size while one is on; only its proportions matter).
 */
export function layerFrame(photo: Photo): Size {
  const results = usePhotoStore.getState().results[photo.id];
  const first = photo.steps.findIndex((step) => stepZone(step) !== 'canvas');
  const { width, height } = inputAt(
    photo,
    results,
    first < 0 ? photo.steps.length : first,
  );
  return { width, height };
}

/**
 * Which frame is the picture under every layer: the last crop or resize on,
 * or the photo itself.
 */
export function layerFrameKey(photo: Photo): FrameKey {
  const first = photo.steps.findIndex((step) => stepZone(step) !== 'canvas');
  const canvas = photo.steps.slice(0, first < 0 ? photo.steps.length : first);
  return canvas.filter((step) => isStepOn(photo, step)).at(-1)?.id ?? 'source';
}
