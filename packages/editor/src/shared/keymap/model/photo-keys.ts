import { msg } from '../../i18n';
import type { KeyCommand } from './types';

/**
 * The photo's own keys, the editor's wherever a panel is: opening, Undo and
 * Redo, and Settings where the app's menu has it (a browser keeps ⌘,).
 */
export const PHOTO_KEYS = {
  open: { id: 'photo.open', what: msg('Open a photo'), keys: ['mod+o'] },
  newCanvas: {
    id: 'photo.new-canvas',
    what: msg('New canvas'),
    keys: ['mod+n'],
  },
  undo: { id: 'photo.undo', what: msg('Undo'), keys: ['mod+z'] },
  redo: {
    id: 'photo.redo',
    what: msg('Redo'),
    keys: ['shift+mod+z', 'mod+y'],
  },
  settings: { id: 'app.settings', what: msg('Settings'), keys: ['mod+,'] },
} satisfies Record<string, KeyCommand>;
