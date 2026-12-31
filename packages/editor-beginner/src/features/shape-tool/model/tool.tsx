import { type HeldTool, msg } from '@photo/editor';
import { ShapesIcon } from 'lucide-react';

import { OptionsTile } from '../../../shared/ui/ways';
import { ShapeOptions, ShapeRow } from '../ui/options';
import { ShapeStage } from '../ui/shape-stage';
import { SHAPES } from './shape';

/** A shape by a drag, each on a layer of its own. */
export const shapeTool: HeldTool = {
  id: SHAPES,
  name: msg('Shapes'),
  icon: ShapesIcon,
  keys: ['u'],
  kind: 'held',
  group: 'draw',
  on: 'photo',
  Options: ShapeOptions,
  Row: ShapeRow,
  RowEnd: OptionsTile,
  Stage: ({ photoId }) => <ShapeStage photoId={photoId} />,
};
