import { type KeyCommand, msg } from '@photo/editor';

/** The photo itself: made better by itself, in black and white, kept as a project. */
export const PHOTO_ONLY_KEYS = {
  auto: { id: 'edits.auto', what: msg('Auto'), keys: ['mod+u'] },
  white: {
    id: 'edits.auto-white',
    what: msg('Auto white balance'),
    keys: ['shift+mod+u'],
  },
  gray: {
    id: 'edits.gray',
    what: msg('Black & white, on and off'),
    keys: ['alt+shift+mod+b'],
  },
  save: { id: 'edits.save', what: msg('Save project'), keys: ['mod+s'] },
  saveAs: {
    id: 'edits.save-as',
    what: msg('Save project as…'),
    keys: ['shift+mod+s'],
  },
} as const satisfies Record<string, KeyCommand>;

/** The photo's edits copied, and put on photos: as on Home. */
export const EDITS_KEYS = {
  copy: { id: 'edits.copy', what: msg('Copy edits'), keys: ['shift+mod+c'] },
  paste: {
    id: 'edits.paste',
    what: msg('Paste edits…'),
    keys: ['shift+mod+v'],
  },
  previous: {
    id: 'edits.previous',
    what: msg('Paste the edits of the photo before'),
    keys: ['alt+mod+v'],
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
  layers: {
    id: 'edits.layers',
    what: msg('The open photos as layers of one'),
    keys: [],
  },
} as const satisfies Record<string, KeyCommand>;

/** All that shows copied as one, and where else than in its place what is copied goes. */
export const PASTE_KEYS = {
  shown: {
    id: 'copy.shown',
    what: msg('Copy all that shows'),
    keys: ['alt+mod+c'],
  },
  inside: {
    id: 'paste.inside',
    what: msg('Paste inside the selection'),
    keys: ['alt+shift+mod+v'],
  },
  outside: {
    id: 'paste.outside',
    what: msg('Paste outside the selection'),
    keys: [],
  },
  under: {
    id: 'paste.under',
    what: msg('Paste under what is selected'),
    keys: [],
  },
  pages: {
    id: 'paste.pages',
    what: msg('Paste on every page'),
    keys: [],
  },
} as const satisfies Record<string, KeyCommand>;

/** Fills what is selected, Photoshop's key. */
export const FILL_KEY: KeyCommand = {
  id: 'area.fill',
  what: msg('Fill what is selected'),
  keys: ['shift+backspace'],
};
