import { type HeldTool, msg } from '@photo/editor';
import { SliceIcon } from 'lucide-react';
import {
  pickSlices,
  SLICE_TOOL,
} from '../../../shared/model/tools/slice-picks';
import { OptionsTile } from '../../../shared/ui/ways';
import { SliceOptions, SliceRow } from '../ui/slice-options';
import { SliceStage } from '../ui/slice-stage';

/** Parts of the photo saved as files of their own: boxes drawn on it, and layers alone. */
export const sliceTool: HeldTool = {
  kind: 'held',
  id: SLICE_TOOL,
  name: msg('Slices'),
  group: 'crop',
  icon: SliceIcon,
  keys: ['shift+x'],
  on: 'photo',
  Options: SliceOptions,
  Row: SliceRow,
  RowEnd: OptionsTile,
  Stage: SliceStage,
  onPutDown: (photoId) => pickSlices(photoId, []),
};
