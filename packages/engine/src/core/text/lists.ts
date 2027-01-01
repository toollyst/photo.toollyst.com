/*
 * Bulleted and numbered lists: what stands before each paragraph of one.
 * A number is never in the text: it is counted from the paragraphs as they
 * are laid out, so it is right whatever comes and goes before it. Pure.
 */

export const LISTS = ['none', 'bullet', 'number'] as const;
export type ListKind = (typeof LISTS)[number];
/** How many levels deep a list goes, from 0. */
export const DEEPEST_LIST = 8;
/** What each level has before it when nothing says otherwise, and on around: marks any font has. */
export const BULLETS = ['•', '–', '·'] as const;
export const NUMBERS = ['1.', 'a.', 'i.'] as const;

/** What of a paragraph's settings makes it part of a list. */
export type ListStyle = {
  list?: ListKind;
  /** What is before it: a bullet, or a number as its first is written (1. (1) 01 a. A. i. I. 가. ①); its level's own when not said. */
  listMark?: string;
  /** How deep it is, from 0. */
  listLevel?: number;
  /** The number it starts at, those after that say the same going on from it; on from the one before when not said. */
  listFrom?: number;
};

/** What in a numbered list's mark is the number. */
const NUMBER = /01|1|a|A|i|I|가|①/;
const ROMAN = [
  [1000, 'm'],
  [900, 'cm'],
  [500, 'd'],
  [400, 'cd'],
  [100, 'c'],
  [90, 'xc'],
  [50, 'l'],
  [40, 'xl'],
  [10, 'x'],
  [9, 'ix'],
  [5, 'v'],
  [4, 'iv'],
  [1, 'i'],
] as const;
const GANADA = Array.from('가나다라마바사아자차카타파하');

function roman(value: number) {
  let left = value;
  let out = '';
  for (const [worth, letters] of ROMAN) {
    while (left >= worth) {
      out += letters;
      left -= worth;
    }
  }
  return out;
}

/** 1 a, 26 z, 27 aa. */
function letters(value: number) {
  let left = value;
  let out = '';
  while (left > 0) {
    left -= 1;
    out = String.fromCharCode(97 + (left % 26)) + out;
    left = Math.floor(left / 26);
  }
  return out;
}

/** 1–50 in a circle; null past them. */
const circled = (value: number) =>
  value <= 20
    ? String.fromCodePoint(0x2460 + value - 1)
    : value <= 35
      ? String.fromCodePoint(0x3251 + value - 21)
      : value <= 50
        ? String.fromCodePoint(0x32b1 + value - 36)
        : null;

/** A number as a list's mark writes it: `mark` with its number this one. */
export function numbered(value: number, mark: string): string {
  const way = NUMBER.exec(mark)?.[0];
  const plain = String(value);
  if (!way) return `${plain}${mark}`;
  const written =
    value < 1
      ? plain
      : way === '01'
        ? plain.padStart(2, '0')
        : way === 'a'
          ? letters(value)
          : way === 'A'
            ? letters(value).toUpperCase()
            : way === 'i'
              ? value < 4000
                ? roman(value)
                : plain
              : way === 'I'
                ? value < 4000
                  ? roman(value).toUpperCase()
                  : plain
                : way === '가'
                  ? (GANADA[value - 1] ?? plain)
                  : way === '①'
                    ? (circled(value) ?? plain)
                    : plain;
  return mark.replace(NUMBER, written);
}

/** What stands before each of a text's paragraphs; null for one in no list. */
export function listMarks(paragraphs: readonly ListStyle[]): (string | null)[] {
  /** The last number of each level of the list being read. */
  const counts: number[] = [];
  /** What each said it starts at. */
  const froms: (number | undefined)[] = [];
  return paragraphs.map(({ list, listMark, listLevel = 0, listFrom }) => {
    if (list !== 'bullet' && list !== 'number') {
      counts.length = 0;
      return null;
    }
    // One further out ends the lists within it.
    counts.length = Math.min(counts.length, listLevel + 1);
    if (list === 'bullet') {
      // A bullet's level has no number to go on from.
      delete counts[listLevel];
      return listMark || BULLETS[listLevel % BULLETS.length];
    }
    const before = counts[listLevel];
    const starts =
      listFrom !== undefined &&
      (before === undefined || froms[listLevel] !== listFrom);
    const value = starts ? listFrom : (before ?? 0) + 1;
    counts[listLevel] = value;
    froms[listLevel] = listFrom;
    return numbered(value, listMark || NUMBERS[listLevel % NUMBERS.length]);
  });
}
