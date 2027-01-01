import { type HeldTool, msg } from '@photo/editor';
import { Grid2x2Icon } from 'lucide-react';

import {
  PatternBrushMore,
  PatternBrushOptions,
  PatternBrushRow,
} from '../ui/options';
import { PatternBrushStage } from '../ui/stage';
import { PATTERN_BRUSH, takePatternBrush } from './settings';

/** Paints a pattern where the brush goes (Photoshop's Pattern Stamp), each stroke one undo. */
export const patternBrushTool: HeldTool = {
  kind: 'held',
  id: PATTERN_BRUSH,
  name: msg('Pattern brush'),
  group: 'draw',
  icon: Grid2x2Icon,
  keys: [],
  on: 'photo',
  Options: PatternBrushOptions,
  Row: PatternBrushRow,
  RowEnd: PatternBrushMore,
  Stage: PatternBrushStage,
  onTake: takePatternBrush,
};
