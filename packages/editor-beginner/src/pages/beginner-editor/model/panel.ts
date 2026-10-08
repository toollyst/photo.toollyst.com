import { definePanel, msg } from '@photo/editor';
import { ImageIcon } from 'lucide-react';

import { BeginnerEditor } from '../ui/beginner-editor';

/**
 * The Beginner editor in the studio's `editor` place: the screen for the
 * open photo. A distribution registers it (`registerPanels`).
 */
export const beginnerPanel = definePanel({
  id: 'beginner',
  title: msg('Editor'),
  icon: ImageIcon,
  places: { editor: BeginnerEditor },
  shortcuts: {
    title: msg('Editor'),
    keys: [
      ['V', msg('Select')],
      ['+', msg('Add')],
      ['T', msg('Text')],
      ['L', msg('Looks')],
      ['C', msg('Crop')],
      ['⌘Z / ⇧⌘Z', msg('Undo / Redo')],
      ['Esc', msg('Leave painting, cropping or a panel')],
    ],
  },
});
