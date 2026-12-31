import { type HeldTool, msg } from '@photo/editor';
import { Rotate3dIcon } from 'lucide-react';

import { WALLS } from '../../../shared/model/tools/three-d';
import { OptionsTile } from '../../../shared/ui/ways';
import { WallsOptions, WallsRow } from '../ui/options';
import { WallsStage } from '../ui/walls-stage';

/** Lays layers on the walls and the floor of a perspective grid. */
export const perspectiveGridTool: HeldTool = {
  id: WALLS,
  name: msg('Perspective grid'),
  icon: Rotate3dIcon,
  kind: 'held',
  group: 'reshape',
  keys: ['shift+v'],
  on: 'selected',
  Options: WallsOptions,
  Row: WallsRow,
  RowEnd: OptionsTile,
  Stage: WallsStage,
};
