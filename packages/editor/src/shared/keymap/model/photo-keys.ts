import { msg } from '../../i18n';
import type { KeyCommand } from './types';

/**
 * The photo's own keys, the editor's wherever a panel is: opening, Undo and
 * Redo, and Settings, Back and Forward where the app's menu has them (a
 * browser keeps ⌘, and its own Back). Back and Forward aren't ⌘[ and ⌘]:
 * those are Photoshop's Bring forward and Send backward.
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
  back: { id: 'app.back', what: msg('Back'), keys: ['mod+arrowleft'] },
  forward: {
    id: 'app.forward',
    what: msg('Forward'),
    keys: ['mod+arrowright'],
  },
} satisfies Record<string, KeyCommand>;
