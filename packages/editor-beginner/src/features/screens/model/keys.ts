import { type KeyCommand, msg } from '@photo/editor';

/** How the whole window looks, and a second one: nothing of it is the photo's. */
export const SCREEN_KEYS = {
  full: {
    id: 'view.full',
    what: msg('The photo alone, as large as the screen'),
    keys: ['shift+mod+enter'],
  },
  lights: {
    id: 'view.lights',
    what: msg('Dark round the photo'),
    keys: ['alt+l'],
  },
  second: {
    id: 'view.second',
    what: msg('The photo in a second window'),
    keys: [],
  },
} satisfies Record<string, KeyCommand>;
