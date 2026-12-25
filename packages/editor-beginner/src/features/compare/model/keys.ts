import { type KeyCommand, msg } from '@photo/editor';

/** What compares the photo, held down or pressed: Lightroom's keys. */
export const COMPARE_KEYS = {
  /** Held: the photo as it was before. */
  before: {
    id: 'view.before',
    what: msg('Before, while held'),
    keys: ['\\'],
  },
  /** Held on a value: the photo without it. */
  without: {
    id: 'view.without',
    what: msg('Without the value you are on, while held'),
    keys: ['alt+\\'],
  },
  beside: {
    id: 'view.beside',
    what: msg('Before and after, side by side'),
    keys: ['y'],
  },
} satisfies Record<string, KeyCommand>;
