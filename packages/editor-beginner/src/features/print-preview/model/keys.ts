import { type KeyCommand, msg } from '@photo/editor';

/** Beside Y, which compares. */
export const PRINT_KEY: KeyCommand = {
  id: 'view.print',
  what: msg('Print preview'),
  keys: ['shift+y'],
};
