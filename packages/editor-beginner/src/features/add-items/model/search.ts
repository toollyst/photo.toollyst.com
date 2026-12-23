import type { Translate } from '@photo/engine';

/** What an item of the Add sheet is found by, in English. */
export type Findable = {
  name: string;
  /** Other words for it, commas between: `tone curve, contrast curve`. */
  words?: string;
  /** Its layer's own choices: Mosaic, Oil … */
  options?: readonly string[];
};

const norm = (text: string) => text.normalize('NFC').toLowerCase().trim();

/** A text as the screen says it and in English. */
const both = (text: string, t: Translate) => [norm(t(text)), norm(text)];

/**
 * How well an item fits what was typed (0 best), or null when a word of it
 * is nowhere: the whole name, a whole word, the start of the name, the start
 * of a word, in the name, in a word, one of its layer's choices.
 */
function rank(item: Findable, typed: string, t: Translate): number | null {
  const query = norm(typed).replace(/\s+/g, ' ');
  const parts = query.split(' ');
  const names = both(item.name, t);
  const words = item.words
    ? both(item.words, t).flatMap((list) => list.split(',').map(norm))
    : [];
  const options = (item.options ?? []).flatMap((option) => both(option, t));
  const all = [...names, ...words, ...options].join('\n');
  if (!parts.every((part) => all.includes(part))) return null;
  const allIn = (text: string) => parts.every((part) => text.includes(part));
  if (names.includes(query)) return 0;
  if (words.includes(query)) return 1;
  if (names.some((name) => name.startsWith(query))) return 2;
  if (words.some((word) => word.startsWith(query))) return 3;
  if (names.some(allIn)) return 4;
  if (words.some(allIn)) return 5;
  return 6;
}

/**
 * The items that hold every word typed, in the screen's language or in
 * English, the best fit first, and in the sheet's order where they fit alike.
 */
export function findItems<Item extends Findable>(
  items: readonly Item[],
  typed: string,
  t: Translate,
): Item[] {
  return items
    .flatMap((item) => {
      const fit = rank(item, typed, t);
      return fit === null ? [] : [{ item, fit }];
    })
    .sort((a, b) => a.fit - b.fit)
    .map(({ item }) => item);
}

/**
 * Where an arrow key goes in a grid of `count` tiles, `columns` across: a
 * tile sideways, a row up or down (the last tile when the row under is
 * shorter); it stays at the ends.
 */
export function moveIn(
  key: string,
  index: number,
  count: number,
  columns: number,
): number {
  if (key === 'ArrowLeft') return Math.max(0, index - 1);
  if (key === 'ArrowRight') return Math.min(count - 1, index + 1);
  if (key === 'ArrowUp') return index >= columns ? index - columns : index;
  const lastRow = Math.floor((count - 1) / columns);
  if (key === 'ArrowDown' && Math.floor(index / columns) < lastRow) {
    return Math.min(count - 1, index + columns);
  }
  return index;
}
