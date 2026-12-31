import { type HeldTool, msg, usePhotoStore } from '@photo/editor';
import { DropletIcon } from 'lucide-react';

import { showColumnForLayer } from '../../../shared/model/column';
import { OptionsTile } from '../../../shared/ui/ways';
import { SpotOptions, SpotRow } from '../ui/options';
import { SpotStage } from '../ui/spot-stage';
import { COLOR_SPOTS, colorizeOf } from './spots';

const fits = (photoId: string) =>
  !!colorizeOf(usePhotoStore.getState().photos[photoId]);

/** Colors put on the photo by hand, over what Colorize gave it. */
export const colorSpotsTool: HeldTool = {
  kind: 'held',
  id: COLOR_SPOTS,
  name: msg('Put colors on the photo'),
  group: 'color',
  icon: DropletIcon,
  keys: [],
  on: 'selected',
  Options: SpotOptions,
  Row: SpotRow,
  RowEnd: OptionsTile,
  Stage: SpotStage,
  onTake: showColumnForLayer,
  fits,
  stays: fits,
};
