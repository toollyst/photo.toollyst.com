import { definePanel, msg } from '@photo/editor';
import { ImageIcon } from 'lucide-react';

import { AppMenus } from '../../../widgets/finder';
import { BeginnerEditor } from '../ui/beginner-editor';
import { BEGINNER_KEYS } from './keys';

/**
 * The Beginner editor in the studio's `editor` place: the screen for the
 * open photo, and its keys in Settings. A distribution registers it
 * (`registerPanels`).
 */
export const beginnerPanel = definePanel({
  id: 'beginner',
  title: msg('Editor'),
  icon: ImageIcon,
  places: { editor: BeginnerEditor },
  boot: AppMenus,
  keys: BEGINNER_KEYS,
});
