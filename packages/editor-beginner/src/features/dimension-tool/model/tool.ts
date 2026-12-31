import { type HeldTool, msg } from '@photo/editor';
import { RulerDimensionLineIcon } from 'lucide-react';

import { DIMENSION } from '../../../shared/model/tools/three-d';
import { OptionsTile } from '../../../shared/ui/ways';
import { DimensionStage } from '../ui/dimension-stage';
import { DimensionOptions, DimensionRow } from '../ui/options';

/** Measures by a drag: a length, an angle or a radius, written on the photo. */
export const dimensionTool: HeldTool = {
  id: DIMENSION,
  name: msg('Dimension'),
  icon: RulerDimensionLineIcon,
  kind: 'held',
  group: 'measure',
  keys: ['shift+d'],
  on: 'photo',
  Options: DimensionOptions,
  Row: DimensionRow,
  RowEnd: OptionsTile,
  Stage: DimensionStage,
};
