import {
  AREA_KEYS,
  BRUSH_KEYS,
  type KeyGroup,
  LAYER_KEYS,
  msg,
  RESELECT_KEY,
} from '@photo/editor';

import { REFINE_KEYS } from '../../../features/area-tools';
import { BESIDE_KEY } from '../../../features/beside';
import { COMPARE_KEYS } from '../../../features/compare';
import { CROP_KEYS } from '../../../features/crop-tool';
import { MOTION_KEY, SPLIT_KEY } from '../../../features/motion';
import { PRINT_KEY } from '../../../features/print-preview';
import { RETOUCH_KEYS } from '../../../features/retouch-tools';
import { SCREEN_KEYS } from '../../../features/screens';
import { SEEN_KEYS } from '../../../features/seen-as';
import { VIEW_KEYS } from '../../../features/view-zoom';
import { NEXT_TOOL_KEY } from '../../../shared/lib/tool-order';
import { COLUMN_KEY } from '../../../shared/model/column-key';
import {
  EDITS_KEYS,
  FILL_KEY,
  PASTE_KEYS,
  PHOTO_ONLY_KEYS,
} from '../../../shared/model/edits-keys';
import { FIND_ANY_KEY } from '../../../shared/model/find-key';
import { FIND_KEY, RENAME_KEY } from '../../../shared/model/layer-list';
import { CLIPPING_KEY } from '../../../shared/model/stage/clipping';
import { STAGE_AID_KEYS } from '../../../shared/model/stage/stage-aid-keys';
import { DOCK_KEYS } from '../../../widgets/dock';

/**
 * The keys the editor answers: its rows of the keymap, listed in Settings ›
 * Keys and bound there again. Moving by the arrows is fixed.
 */
export const BEGINNER_KEYS: KeyGroup[] = [
  {
    name: msg('Tools'),
    keys: [...DOCK_KEYS, NEXT_TOOL_KEY],
  },
  {
    name: msg('View'),
    keys: [
      FIND_ANY_KEY,
      VIEW_KEYS.zoomIn,
      VIEW_KEYS.zoomOut,
      VIEW_KEYS.fit,
      VIEW_KEYS.whole,
      VIEW_KEYS.mirror,
      VIEW_KEYS.upright,
      VIEW_KEYS.hand,
      ...Object.values(COMPARE_KEYS),
      BESIDE_KEY,
      ...Object.values(SCREEN_KEYS),
      ...Object.values(SEEN_KEYS),
      PRINT_KEY,
      MOTION_KEY,
      SPLIT_KEY,
      CLIPPING_KEY,
      COLUMN_KEY,
      ...Object.values(STAGE_AID_KEYS),
    ],
  },
  {
    name: msg('Photo'),
    keys: [
      ...Object.values(PHOTO_ONLY_KEYS),
      ...Object.values(PASTE_KEYS),
      ...Object.values(EDITS_KEYS),
    ],
  },
  {
    name: msg('Selection'),
    keys: [
      ...Object.values(AREA_KEYS),
      RESELECT_KEY,
      FILL_KEY,
      ...Object.values(REFINE_KEYS),
    ],
  },
  {
    name: msg('Layers'),
    keys: [
      LAYER_KEYS.duplicate,
      LAYER_KEYS.group,
      LAYER_KEYS.ungroup,
      LAYER_KEYS.up,
      LAYER_KEYS.down,
      LAYER_KEYS['select-up'],
      LAYER_KEYS['select-down'],
      {
        what: msg('Move by 1 px (⇧ 10 px)'),
        keys: ['arrowleft', 'arrowup', 'arrowright', 'arrowdown'],
      },
      RENAME_KEY,
      LAYER_KEYS.merge,
      LAYER_KEYS.stamp,
      FIND_KEY,
      LAYER_KEYS.lock,
      LAYER_KEYS.delete,
    ],
  },
  {
    name: msg('Crop'),
    keys: Object.values(CROP_KEYS),
  },
  {
    name: msg('Brush'),
    keys: [
      BRUSH_KEYS.smaller,
      BRUSH_KEYS.larger,
      BRUSH_KEYS.softer,
      BRUSH_KEYS.harder,
      BRUSH_KEYS.swap,
      RETOUCH_KEYS.other,
    ],
  },
];
