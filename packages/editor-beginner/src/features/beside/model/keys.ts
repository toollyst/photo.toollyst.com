import { type KeyCommand, msg } from '@photo/editor';

/** Another photo, or this one once more, beside the one worked on. */
export const BESIDE_KEY: KeyCommand = {
  id: 'view.two',
  what: msg('Another photo beside this one'),
  keys: ['shift+n'],
};
