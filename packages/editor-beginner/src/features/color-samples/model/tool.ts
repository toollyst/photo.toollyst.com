import { type HeldTool, msg } from '@photo/editor';
import { PipetteIcon } from 'lucide-react';

import { OptionsTile } from '../../../shared/ui/ways';
import { SampleOptions, SampleRow } from '../ui/sample-options';
import { SampleStage } from '../ui/sample-stage';

/** Pins places on the photo whose color is read in numbers while its values change. */
export const colorSamplesTool: HeldTool = {
  kind: 'held',
  id: 'color-samples',
  name: msg('Color samples'),
  group: 'measure',
  icon: PipetteIcon,
  keys: [],
  on: 'photo',
  Options: SampleOptions,
  Row: SampleRow,
  RowEnd: OptionsTile,
  Stage: SampleStage,
};
