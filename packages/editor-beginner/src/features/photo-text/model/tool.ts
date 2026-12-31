import { type HeldTool, msg } from '@photo/editor';
import { ScanTextIcon } from 'lucide-react';

import { PHOTO_TEXT } from '../../../shared/model/tools/photo-text';
import { LinesMore, LinesOptions, LinesRow } from '../ui/lines-options';
import { LinesStage } from '../ui/lines-stage';
import { stopMaking, takeLines } from './lines';

/** Reads the text in the photo, and makes texts to edit of its lines. */
export const photoTextTool: HeldTool = {
  kind: 'held',
  id: PHOTO_TEXT,
  name: msg('Text in the photo'),
  group: 'type',
  icon: ScanTextIcon,
  keys: [],
  on: 'photo',
  Options: LinesOptions,
  Row: LinesRow,
  RowEnd: LinesMore,
  Stage: LinesStage,
  onTake: takeLines,
  onPutDown: stopMaking,
};
