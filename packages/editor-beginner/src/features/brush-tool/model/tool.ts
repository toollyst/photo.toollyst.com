import { type HeldTool, msg } from '@photo/editor';
import { BrushIcon } from 'lucide-react';

import { OptionsTile } from '../../../shared/ui/ways';
import { BrushOptions, BrushRow } from '../ui/brush-options';
import { BrushStage } from '../ui/brush-stage';

/**
 * Paints on the selected paint layer; with another thing selected, the
 * first stroke makes one. Each stroke is one undo, the first with its layer.
 */
export const brushTool: HeldTool = {
  kind: 'held',
  id: 'brush',
  name: msg('Brush'),
  group: 'draw',
  icon: BrushIcon,
  keys: ['b'],
  on: 'selected',
  paints: true,
  Options: BrushOptions,
  Row: BrushRow,
  RowEnd: OptionsTile,
  Stage: BrushStage,
};
