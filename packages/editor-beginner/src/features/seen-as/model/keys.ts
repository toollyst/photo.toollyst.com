import { type KeyCommand, msg } from '@photo/editor';

/** Other ways to see the photo while it is worked on, and views to come back to. */
export const SEEN_KEYS = {
  only: {
    id: 'view.only',
    what: msg('Only what is selected'),
    keys: ['alt+i'],
  },
  lines: { id: 'view.lines', what: msg('Lines only'), keys: ['alt+o'] },
  pixels: {
    id: 'view.pixels',
    what: msg('As pixels of the file'),
    keys: ['alt+p'],
  },
  inside: {
    id: 'view.inside',
    what: msg('Only what is inside the cut'),
    keys: [],
  },
  protan: {
    id: 'view.protan',
    what: msg('As seen without red cones'),
    keys: [],
  },
  deutan: {
    id: 'view.deutan',
    what: msg('As seen without green cones'),
    keys: [],
  },
  tritan: {
    id: 'view.tritan',
    what: msg('As seen without blue cones'),
    keys: [],
  },
  tiled: { id: 'view.tiled', what: msg('Repeated on every side'), keys: [] },
  marks: {
    id: 'view.marks',
    what: msg('The middle and the safe areas'),
    keys: [],
  },
  over: { id: 'view.over', what: msg('Another photo over it'), keys: [] },
  print: {
    id: 'view.print-size',
    what: msg('As large as it prints'),
    keys: [],
  },
  keep: { id: 'view.keep', what: msg('Keep this view'), keys: [] },
} satisfies Record<string, KeyCommand>;
