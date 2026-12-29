import { type KeyCommand, msg } from '@photo/editor';

/** The photo's edits copied, and put on photos: as on Home. */
export const EDITS_KEYS = {
  copy: { id: 'edits.copy', what: msg('Copy edits'), keys: ['shift+mod+c'] },
  paste: {
    id: 'edits.paste',
    what: msg('Paste edits…'),
    keys: ['shift+mod+v'],
  },
  export: {
    id: 'edits.export',
    what: msg('Export with settings…'),
    keys: ['shift+mod+e'],
  },
  pages: {
    id: 'edits.pages',
    what: msg('Print, book, slideshow…'),
    keys: ['mod+p'],
  },
  merge: {
    id: 'edits.merge',
    what: msg('Merge the open photos…'),
    keys: ['shift+mod+m'],
  },
} as const satisfies Record<string, KeyCommand>;
