import { type HeldTool, msg } from '@photo/editor';
import { Grid3x3Icon } from 'lucide-react';

import { OptionsTile } from '../../../shared/ui/ways';
import { LineStage } from '../ui/line-stage';
import { LineShapeOptions, LineShapeRow } from '../ui/options';
import { LINE_SHAPES } from './ways';

/** An arc, a spiral, a grid or a round one, by a drag. */
export const lineShapesTool: HeldTool = {
  id: LINE_SHAPES,
  name: msg('Lines and grids'),
  icon: Grid3x3Icon,
  keys: [],
  kind: 'held',
  group: 'draw',
  on: 'photo',
  Options: LineShapeOptions,
  Row: LineShapeRow,
  RowEnd: OptionsTile,
  Stage: ({ photoId }) => <LineStage photoId={photoId} />,
};
