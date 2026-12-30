import { type HeldTool, msg } from '@photo/editor';
import { Hash, RulerIcon } from 'lucide-react';

import { OptionsTile } from '../../../shared/ui/ways';
import {
  CountOptions,
  CountRow,
  MeasureOptions,
  MeasureRow,
} from '../ui/options';
import { CountStage, MeasureStage } from '../ui/stages';

/** Says how long and at what angle a line on the photo is; nothing is drawn on it. */
export const measureTool: HeldTool = {
  kind: 'held',
  id: 'measure',
  name: msg('Measure'),
  group: 'measure',
  icon: RulerIcon,
  keys: ['i'],
  on: 'photo',
  Options: MeasureOptions,
  Row: MeasureRow,
  RowEnd: OptionsTile,
  Stage: MeasureStage,
};

/** Counts things on the photo, a mark each. */
export const countTool: HeldTool = {
  kind: 'held',
  id: 'count',
  name: msg('Count'),
  group: 'measure',
  icon: Hash,
  keys: ['shift+i'],
  on: 'photo',
  Options: CountOptions,
  Row: CountRow,
  RowEnd: OptionsTile,
  Stage: CountStage,
};
