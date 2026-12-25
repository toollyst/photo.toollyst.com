import { CROP_TOOL } from '@photo/doc';
import { type HeldTool, msg, usePhotoStore } from '@photo/editor';
import { CropIcon } from 'lucide-react';

import { selectPhoto } from '../../../shared/lib/photo-layers';
import { CropOptions } from '../ui/crop-options';
import { CropStage } from '../ui/crop-stage';
import { letGo } from './crop';

/**
 * Cropping: a frame on all of the photo as it is developed. The photo has a
 * crop once the frame or its shape is changed, not for being looked at; it
 * is the canvas's, so something selected ends it, what was cropped stays.
 */
export const cropTool: HeldTool = {
  kind: 'held',
  id: 'crop',
  name: msg('Crop'),
  group: 'crop',
  icon: CropIcon,
  keys: ['c'],
  on: 'photo',
  frames: CROP_TOOL,
  Options: CropOptions,
  Stage: CropStage,
  onTake: selectPhoto,
  onPutDown: letGo,
  stays: (photoId) =>
    usePhotoStore.getState().photos[photoId]?.selection.kind === 'source',
};
