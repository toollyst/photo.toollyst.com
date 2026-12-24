import { type HeldTool, msg, removeArea, usePhotoStore } from '@photo/editor';
import type { Stroke } from '@photo/engine';
import { EraserIcon } from 'lucide-react';

import { selectPhoto } from '../../../shared/lib/photo-layers';
import { EraseOptions, EraseRow } from '../ui/erase-options';
import { EraseStage } from '../ui/erase-stage';

/**
 * Painting over what should go, as many strokes as it takes; Done (Enter,
 * another tool) takes it out in one edit.
 */
export const eraseTool: HeldTool = {
  kind: 'held',
  id: 'erase',
  name: msg('Erase'),
  group: 'retouch',
  icon: EraserIcon,
  keys: ['j'],
  on: 'photo',
  Options: EraseOptions,
  Row: EraseRow,
  Stage: EraseStage,
  onTake: selectPhoto,
  finish: (photoId, strokes) => {
    const photo = usePhotoStore.getState().photos[photoId];
    if (!photo) return;
    removeArea(photo, {
      kind: 'brush',
      strokes: [...strokes] as Stroke[],
      feather: 0,
      invert: false,
    });
  },
};
