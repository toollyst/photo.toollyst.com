import { type KeyCommand, msg } from '@photo/editor';

/** Folds the column, or opens it. */
export const COLUMN_KEY: KeyCommand = {
  id: 'view.properties',
  what: msg('Show or hide the properties'),
  keys: ['mod+.'],
};
