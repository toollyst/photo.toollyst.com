import { msg } from '../../i18n';
import type { KeyCommand } from './types';

/**
 * The keys for what is selected of the photo, by the feature each runs;
 * Photoshop's by default. The app's Edit menu has Select all too.
 */
export const AREA_KEYS = {
  'select-all': {
    id: 'area.all',
    what: msg('Select all'),
    keys: ['mod+a'],
  },
  deselect: { id: 'area.none', what: msg('Deselect'), keys: ['mod+d'] },
  'invert-area': {
    id: 'area.invert',
    what: msg('Invert selection'),
    keys: ['shift+mod+i'],
  },
} satisfies Record<string, KeyCommand>;

/** Selects again what was selected before nothing was. */
export const RESELECT_KEY: KeyCommand = {
  id: 'area.again',
  what: msg('Reselect'),
  keys: ['shift+mod+d'],
};
