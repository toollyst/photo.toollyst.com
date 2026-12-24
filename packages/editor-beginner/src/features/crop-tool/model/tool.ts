import { type HeldTool, msg, selectOne, usePhotoStore } from '@photo/editor';
import { CropIcon } from 'lucide-react';

import {
  PHOTO_LAYERS,
  photoStep,
  selectPhoto,
} from '../../../shared/lib/photo-layers';
import { CropOptions } from '../ui/crop-options';

/** Whether the photo's crop is what is selected, its frame on the photo. */
function onCrop(photoId: string) {
  const selection = usePhotoStore.getState().photos[photoId]?.selection;
  return (
    selection?.kind === 'step' &&
    selection.stepId === photoStep(photoId, PHOTO_LAYERS.crop)?.id
  );
}

/**
 * Cropping: the photo's crop is selected, so its frame shows over the
 * picture (added, uncropped, when there is none yet). It is the canvas's:
 * something else selected ends it, what was cropped stays.
 */
export const cropTool: HeldTool = {
  kind: 'held',
  id: 'crop',
  name: msg('Crop'),
  group: 'crop',
  icon: CropIcon,
  keys: ['c'],
  on: 'photo',
  Options: CropOptions,
  onTake: (photoId) => {
    const store = usePhotoStore.getState();
    const crop = photoStep(photoId, PHOTO_LAYERS.crop);
    // A crop is a canvas step: the store keeps it before every layer.
    const id = crop?.id ?? store.insertStep(photoId, PHOTO_LAYERS.crop, 0);
    if (id) selectOne(photoId, { kind: 'step', stepId: id });
  },
  onPutDown: (photoId) => {
    if (onCrop(photoId)) selectPhoto(photoId);
  },
  stays: onCrop,
};
