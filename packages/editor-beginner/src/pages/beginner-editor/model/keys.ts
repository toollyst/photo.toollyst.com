import { type KeyGroup, LAYER_KEYS, msg } from '@photo/editor';

import { DOCK_KEYS } from '../../../widgets/dock';

/** The keys the editor answers, for Settings › Keys. */
export const BEGINNER_KEYS: KeyGroup[] = [
  {
    name: msg('Tools'),
    keys: [...DOCK_KEYS, { what: msg('Hand'), key: 'H' }],
  },
  {
    name: msg('View'),
    keys: [
      { what: msg('Zoom in'), key: '⌘+' },
      { what: msg('Zoom out'), key: '⌘−' },
      { what: msg('Fit on screen'), key: '⌘0' },
      { what: msg('Hand while held'), key: 'Space' },
    ],
  },
  {
    name: msg('Layers'),
    keys: [
      { what: msg('Duplicate'), key: LAYER_KEYS.duplicate },
      { what: msg('Put on a layer of its own'), key: LAYER_KEYS.group },
      { what: msg('Take apart'), key: LAYER_KEYS.ungroup },
      { what: msg('Bring forward'), key: LAYER_KEYS.up },
      { what: msg('Send backward'), key: LAYER_KEYS.down },
      { what: msg('Select the layer above'), key: LAYER_KEYS['select-up'] },
      { what: msg('Select the layer below'), key: LAYER_KEYS['select-down'] },
      { what: msg('Move by 1 px (⇧ 10 px)'), key: '← ↑ → ↓' },
      { what: msg('Lock'), key: LAYER_KEYS.lock },
      { what: msg('Delete'), key: LAYER_KEYS.delete },
    ],
  },
];
