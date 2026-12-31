import { type KeyCommand, type KeyGroup, msg } from '@photo/editor';

/*
 * The keys while photos are looked at large. Marks (flags, stars, labels)
 * are the library's own, so they are bound once for both.
 */

const key = (id: string, what: string, ...keys: string[]) =>
  ({
    id: `look.${id}`,
    what,
    keys,
    place: 'look',
  }) as const satisfies KeyCommand;

export const LOOK_KEYS = {
  close: key('close', msg('All photos'), 'space', 'escape'),
  open: key('open', msg('Open in the editor'), 'enter'),
  zoom: key('zoom', msg('Whole or 100%'), 'z'),
  closer: key('closer', msg('Closer'), '='),
  farther: key('farther', msg('Farther'), '-'),
  beside: key('beside', msg('Compare with the next'), 'c'),
  after: key('after', msg('Next in its place'), 'alt+arrowright'),
  before: key('before', msg('Previous in its place'), 'alt+arrowleft'),
  out: key('out', msg('Compare without it'), 'backspace', 'delete'),
  face: key('face', msg('Next face'), 'f'),
  faces: key('faces', msg('Show faces'), 'shift+f'),
  focus: key('focus', msg('Where it was focused'), 'a'),
  marks: key('marks', msg('Show where it was focused'), 'shift+a'),
  info: key('info', msg('Information'), 'i'),
} as const;

/** They are listed in Settings › Keys as one group. */
export const LOOK_KEY_GROUP: KeyGroup = {
  name: msg('Looking closer'),
  keys: [
    {
      what: msg('Previous or next photo'),
      keys: ['arrowleft', 'arrowright'],
      place: 'look',
    },
    ...Object.values(LOOK_KEYS),
  ],
};
