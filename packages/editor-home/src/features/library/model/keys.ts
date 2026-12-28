import type { ColorLabel } from '@photo/doc';
import { type KeyCommand, type KeyGroup, msg } from '@photo/editor';

/*
 * The keys on Home's photos, Lightroom's: they answer there alone (`place`),
 * so the editor's tools keep the same letters.
 */

const key = (id: string, what: string, ...keys: string[]) =>
  ({
    id: `library.${id}`,
    what,
    keys,
    place: 'library',
  }) as const satisfies KeyCommand;

export const LIBRARY_KEYS = {
  all: key('all', msg('Select all'), 'mod+a'),
  none: key('none', msg('Deselect'), 'mod+d', 'escape'),
  toggle: key('toggle', msg('Select or not'), 'space'),
  pick: key('pick', msg('Flag as a pick'), 'p'),
  reject: key('reject', msg('Flag as a reject'), 'x'),
  unflag: key('unflag', msg('Take the flag off'), 'u'),
  stack: key('stack', msg('Stack'), 'mod+g'),
  unstack: key('unstack', msg('Unstack'), 'shift+mod+g'),
  expand: key('expand', msg('Open or close the stack'), 's'),
  smaller: key('smaller', msg('Smaller photos'), '-'),
  larger: key('larger', msg('Larger photos'), '='),
  remove: key('remove', msg('Remove'), 'backspace', 'delete'),
} as const;

/** Stars by their number. */
export const RATING_KEYS = [
  key('rate-0', msg('No stars'), '0'),
  key('rate-1', msg('1 star'), '1'),
  key('rate-2', msg('2 stars'), '2'),
  key('rate-3', msg('3 stars'), '3'),
  key('rate-4', msg('4 stars'), '4'),
  key('rate-5', msg('5 stars'), '5'),
];

/** Labels, the four Lightroom has keys for. */
export const LABEL_KEYS: { label: ColorLabel; command: KeyCommand }[] = [
  { label: 'red', command: key('label-red', msg('Red label'), '6') },
  { label: 'yellow', command: key('label-yellow', msg('Yellow label'), '7') },
  { label: 'green', command: key('label-green', msg('Green label'), '8') },
  { label: 'blue', command: key('label-blue', msg('Blue label'), '9') },
];

/** They are listed in Settings › Keys as one group. */
export const LIBRARY_KEY_GROUP: KeyGroup = {
  name: msg('Home'),
  keys: [
    {
      what: msg('Move between photos'),
      keys: ['arrowleft', 'arrowup', 'arrowright', 'arrowdown'],
      place: 'library',
    },
    ...Object.values(LIBRARY_KEYS),
    ...RATING_KEYS,
    ...LABEL_KEYS.map(({ command }) => command),
  ],
};
