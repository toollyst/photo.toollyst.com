import { PERSPECTIVE_CROP_TOOL } from '@photo/doc';
import { type HeldTool, msg, putDown, usePhotoStore } from '@photo/editor';
import { ScanIcon } from 'lucide-react';

import { selectPhoto } from '../../../shared/lib/photo-layers';
import { CornerOptions, CornerRow } from '../ui/corner-options';
import { CornerStage } from '../ui/corner-stage';
import { type Piece, readLens, straighten } from './in-hand';

/**
 * The perspective crop: four corners put on a flat thing seen from the
 * side (a page, a sign), which comes out as seen face on. The photo is as
 * it was until Done or Enter; put down any other way, or Escape, it is
 * dropped (and is what the next Undo gives back).
 */
export const perspectiveCropTool: HeldTool = {
  kind: 'held',
  id: 'perspective-crop',
  name: msg('Perspective crop'),
  group: 'crop',
  icon: ScanIcon,
  keys: ['shift+c'],
  on: 'photo',
  frames: PERSPECTIVE_CROP_TOOL,
  Options: CornerOptions,
  Row: CornerRow,
  Stage: CornerStage,
  onTake: (photoId) => {
    selectPhoto(photoId);
    void readLens(photoId);
  },
  stays: (photoId) =>
    usePhotoStore.getState().photos[photoId]?.selection.kind === 'source',
  keeps: true,
  drops: true,
  finish: (photoId, pieces) => {
    straighten(photoId, pieces.at(-1) as Piece);
    putDown(photoId);
  },
};
