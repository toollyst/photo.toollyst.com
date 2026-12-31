import { type HeldTool, msg, usePhotoStore } from '@photo/editor';
import { Grid3x3Icon, ScalingIcon } from 'lucide-react';
import { bendable } from '../../../shared/model/tools/bent-box';
import { CornersStage } from '../ui/corners-stage';
import { CornersOptions, WarpOptions, WarpRow } from '../ui/options';
import { WarpStage } from '../ui/warp-stage';
import { CORNERS, WARP } from './bend';

const pictureOn = (photoId: string) => {
  const photo = usePhotoStore.getState().photos[photoId];
  return photo ? bendable(photo) : null;
};

/** What was selected as a tool was taken: it is for that picture alone. */
let taken: string | null = null;

const forPicture = {
  kind: 'held',
  // Its button is with the picture's values.
  group: 'color',
  keys: [],
  on: 'selected',
  fits: (photoId: string) => !!pictureOn(photoId),
  onTake: (photoId: string) => {
    taken = pictureOn(photoId);
  },
  stays: (photoId: string) => pictureOn(photoId) === taken,
} as const;

/** The tools that bend a picture laid on the photo. */
export const BEND_TOOLS: readonly HeldTool[] = [
  {
    ...forPicture,
    id: WARP,
    name: msg('Warp'),
    icon: Grid3x3Icon,
    Options: WarpOptions,
    Row: WarpRow,
    Stage: WarpStage,
  },
  {
    ...forPicture,
    id: CORNERS,
    name: msg('Perspective'),
    icon: ScalingIcon,
    Options: CornersOptions,
    Stage: CornersStage,
  },
];
