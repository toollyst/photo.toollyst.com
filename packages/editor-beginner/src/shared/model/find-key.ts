import { type KeyCommand, msg } from '@photo/editor';

/** Finds anything by its name. */
export const FIND_ANY_KEY: KeyCommand = {
  id: 'view.find',
  what: msg('Find a command'),
  keys: ['mod+k'],
};
