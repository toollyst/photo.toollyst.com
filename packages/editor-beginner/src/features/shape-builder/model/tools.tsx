import { type HeldTool, msg } from '@photo/editor';
import { SquaresUniteIcon } from 'lucide-react';

import { OptionsTile } from '../../../shared/ui/ways';
import { BuildStage } from '../ui/build-stage';
import { BuildOptions, BuildRow } from '../ui/options';
import { BUILDER } from './ways';

/** Overlapping shapes put together, taken away, cut and linked by hand. */
export const shapeBuilderTool: HeldTool = {
  id: BUILDER,
  name: msg('Shape builder'),
  icon: SquaresUniteIcon,
  keys: ['shift+b'],
  kind: 'held',
  group: 'draw',
  on: 'selected',
  Options: BuildOptions,
  Row: BuildRow,
  RowEnd: OptionsTile,
  Stage: ({ photoId }) => <BuildStage photoId={photoId} />,
};
