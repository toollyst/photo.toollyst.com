import { type ColorLabel, type Flag, KEYWORD_SET_SIZE } from '@photo/doc';
import {
  flagPhotos,
  type KeyCommand,
  type KeyGroup,
  labelPhotos,
  msg,
  ratePhotos,
  translate,
  useWorksStore,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';

/*
 * The keys on Home's photos, Lightroom's: they answer there alone (`place`),
 * so the editor's tools keep the same letters.
 */

/** What a person says of photos with one press. */
export type PhotoMark =
  | { flag: Flag | null }
  | { rating: number }
  | { label: ColorLabel };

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
  look: key('look', msg('Look closer'), 'space', 'e'),
  toggle: key('toggle', msg('Select or not'), 'shift+space'),
  pick: key('pick', msg('Flag as a pick'), 'p'),
  reject: key('reject', msg('Flag as a reject'), 'x'),
  unflag: key('unflag', msg('Take the flag off'), 'u'),
  stack: key('stack', msg('Stack'), 'mod+g'),
  unstack: key('unstack', msg('Unstack'), 'shift+mod+g'),
  expand: key('expand', msg('Open or close the stack'), 's'),
  smaller: key('smaller', msg('Smaller photos'), '-'),
  larger: key('larger', msg('Larger photos'), '='),
  list: key('list', msg('Collections and keywords'), 'b'),
  info: key('info', msg('Information'), 'i'),
  copy: key('copy', msg('Copy edits'), 'shift+mod+c'),
  paste: key('paste', msg('Paste edits…'), 'shift+mod+v'),
  painter: key('painter', msg('Painter'), 'alt+mod+k'),
  little: key('little', msg('Change a little…'), 'd'),
  export: key('export', msg('Export…'), 'shift+mod+e'),
  pages: key('pages', msg('Print, book, slideshow…'), 'mod+p'),
  merge: key('merge', msg('Merge photos…'), 'shift+mod+m'),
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

/** What a command marks photos with; null when it is no mark. */
export function markOf(id: string | null): PhotoMark | null {
  if (!id) return null;
  if (id === LIBRARY_KEYS.pick.id) return { flag: 'pick' };
  if (id === LIBRARY_KEYS.reject.id) return { flag: 'reject' };
  if (id === LIBRARY_KEYS.unflag.id) return { flag: null };
  const rating = RATING_KEYS.findIndex((each) => each.id === id);
  if (rating >= 0) return { rating };
  const label = LABEL_KEYS.find(({ command }) => command.id === id)?.label;
  return label ? { label } : null;
}

const WORDS_AT_HAND = [
  msg('The 1st keyword at hand'),
  msg('The 2nd keyword at hand'),
  msg('The 3rd keyword at hand'),
  msg('The 4th keyword at hand'),
  msg('The 5th keyword at hand'),
  msg('The 6th keyword at hand'),
  msg('The 7th keyword at hand'),
  msg('The 8th keyword at hand'),
  msg('The 9th keyword at hand'),
];

/** The keywords at hand, by their place. */
export const HAND_KEYS = Array.from({ length: KEYWORD_SET_SIZE }, (_, i) =>
  key(`word-${i + 1}`, WORDS_AT_HAND[i], `alt+${i + 1}`),
);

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
    ...HAND_KEYS,
  ],
};

/** Says when the device didn't keep what was said of a photo. */
export const kept = (change: Promise<unknown>) =>
  change.catch(() => {
    toast.add({
      type: 'error',
      title: translate('Couldn’t save your work'),
      description: translate('Try again.'),
    });
  });

/** Marks photos: a flag, stars, or a label, which comes off when all of them have it. */
export function markPhotos(ids: readonly string[], mark: PhotoMark) {
  if ('flag' in mark) return kept(flagPhotos(ids, mark.flag));
  if ('rating' in mark) return kept(ratePhotos(ids, mark.rating));
  const of = new Set(ids);
  // From all of them: one looked at may no longer be found by the filter.
  const have = (useWorksStore.getState().works ?? []).filter((photo) =>
    of.has(photo.id),
  );
  const { label } = mark;
  const same = have.length > 0 && have.every((p) => p.info.label === label);
  return kept(labelPhotos(ids, same ? null : label));
}
