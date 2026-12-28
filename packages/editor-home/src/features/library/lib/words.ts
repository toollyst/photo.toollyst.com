import type { ColorLabel, LibrarySort } from '@photo/doc';
import { msg } from '@photo/editor';

/** What the photos go by, as the menu says it. */
export const SORT_WORDS: Record<LibrarySort, string> = {
  edited: msg('Last edited'),
  added: msg('Date added'),
  taken: msg('Date taken'),
  name: msg('Name'),
  rating: msg('Stars'),
  space: msg('Space taken'),
};

/** Each label's name, and the token it is drawn with. */
export const LABELS: Record<ColorLabel, { word: string; className: string }> = {
  red: { word: msg('Red'), className: 'bg-label-red' },
  yellow: { word: msg('Yellow'), className: 'bg-label-yellow' },
  green: { word: msg('Green'), className: 'bg-label-green' },
  blue: { word: msg('Blue'), className: 'bg-label-blue' },
  purple: { word: msg('Purple'), className: 'bg-label-purple' },
};

/** Stars by their number, from none. */
export const STAR_WORDS = [
  msg('No stars'),
  msg('1 star'),
  msg('2 stars'),
  msg('3 stars'),
  msg('4 stars'),
  msg('5 stars'),
] as const;
