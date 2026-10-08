import type { Size } from '@photo/engine';
import { stepZone } from '@photo/engine-director';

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
