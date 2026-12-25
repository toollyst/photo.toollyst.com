import { type HeldTool, msg } from '@photo/editor';
import { HistoryIcon } from 'lucide-react';

import {
  HistoryBrushMore,
  HistoryBrushOptions,
  HistoryBrushRow,
} from '../ui/options';
import { HistoryBrushStage } from '../ui/stage';
import { finishPainting, HISTORY_BRUSH } from './paint';

/**
 * Paints the photo back as it was: as opened, at a snapshot or at an edit.
 * On a layer of its own on top; each stroke is one undo, but those painted
 * while the moment's picture is first drawn, which are one together.
 */
export const historyBrushTool: HeldTool = {
  kind: 'held',
  id: HISTORY_BRUSH,
  name: msg('History brush'),
  group: 'draw',
  icon: HistoryIcon,
  keys: [],
  on: 'photo',
  Options: HistoryBrushOptions,
  Row: HistoryBrushRow,
  RowEnd: HistoryBrushMore,
  Stage: HistoryBrushStage,
  finish: finishPainting,
};
