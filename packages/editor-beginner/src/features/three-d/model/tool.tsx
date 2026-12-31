import { type HeldTool, msg, usePhotoStore } from '@photo/editor';
import { BoxIcon } from 'lucide-react';

import { THREE_D } from '../../../shared/model/tools/three-d';
import { OptionsTile } from '../../../shared/ui/ways';
import { SolidOptions, SolidRow } from '../ui/options';
import { TurnStage } from '../ui/turn-stage';
import { solidStep } from './solid';

const stepOn = (photoId: string) => {
  const photo = usePhotoStore.getState().photos[photoId];
  return photo ? (solidStep(photo)?.id ?? null) : null;
};

/** Makes a shape, a path or a text a 3D object, and turns it on the photo. */
export const threeDTool: HeldTool = {
  id: THREE_D,
  name: msg('3D'),
  icon: BoxIcon,
  kind: 'held',
  // Its button is with the shape's values.
  group: 'color',
  keys: [],
  on: 'selected',
  fits: (photoId) => !!stepOn(photoId),
  stays: (photoId) => !!stepOn(photoId),
  Options: SolidOptions,
  Row: SolidRow,
  RowEnd: OptionsTile,
  Stage: ({ photoId }) => <TurnStage photoId={photoId} />,
};
