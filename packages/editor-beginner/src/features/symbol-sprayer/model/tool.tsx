import { type HeldTool, msg } from '@photo/editor';
import { SprayCanIcon } from 'lucide-react';

import { OptionsTile } from '../../../shared/ui/ways';
import { SprayOptions, SprayRow } from '../ui/options';
import { SprayStage } from '../ui/stage';
import { SPRAYER } from './spray';

/** Copies of a layer laid by a stroke, and pushed about by more. */
export const symbolSprayerTool: HeldTool = {
  id: SPRAYER,
  name: msg('Spray copies'),
  icon: SprayCanIcon,
  keys: ['shift+s'],
  kind: 'held',
  group: 'draw',
  on: 'selected',
  Options: SprayOptions,
  Row: SprayRow,
  RowEnd: OptionsTile,
  Stage: ({ photoId }) => <SprayStage photoId={photoId} />,
};
