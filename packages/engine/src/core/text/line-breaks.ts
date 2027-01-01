/*
 * Where a line of Korean, Japanese or Chinese may break besides its spaces
 * (W3C klreq 7.1, jlreq 3.1.7–3.1.10): Hangul between words or anywhere, as
 * the paragraph says; kana and Chinese characters, written without spaces,
 * anywhere; never before what can't start a line or after what can't end
 * one, nor within a number, a dash or an ellipsis. Pure.
 */

import { clustersOf, isComplex, wordPlaces } from './scripts';

/** Whether Hangul breaks between its words, or anywhere. */
export const LINE_BREAKS = ['words', 'letters'] as const;
export type LineBreaks = (typeof LINE_BREAKS)[number];

/** Spaces a line may break at: not the no-break ones, which hold the words beside them together. */
export const BREAKING_SPACES = /([^\S\u00a0\u2007\u202f\ufeff]+)/;
/** A hyphen that shows only where a line ends with it. */
export const SOFT_HYPHEN = '\u00ad';
/** A new line in the same paragraph. */
export const LINE_SEPARATOR = '\u2028';
/** Where a line may break with nothing to see. */
const ZERO_SPACE = '\u200b';
/** Letters with nothing to see wherever they are. */
const UNSEEN =
  /\u034f|[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/;
export const isUnseen = (letter: string) => UNSEEN.test(letter);

const HANGUL = /[\u1100-\u11ff\u3130-\u318f\ua960-\ua97f\uac00-\ud7ff]/;
/** Written without spaces: kana, Chinese characters, their numbers and marks. */
const SPACELESS =
  /[\u3005-\u3007\u3021-\u3029\u3031-\u3035\u3038-\u303b\u3041-\u30ff\u31f0-\u31ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f\u{20000}-\u{3ffff}]/u;
/** Set in a square of their own: brackets, commas, full stops, wide forms. */
const WIDE_MARK =
  /[\u3000-\u3004\u3008-\u3020\u3030\u303d\uff01-\uff65\uffe0-\uffe6]/;

/** Marks that go with the letter before: accents, the later parts of a taken-apart Hangul letter, joiners. */
const JOINS_BEFORE =
  /\p{M}|\u200d|[\u1160-\u11ff\ud7b0-\ud7fb]|[\u{1f3fb}-\u{1f3ff}]/u;

const setOf = (letters: string) => new Set(Array.from(letters));
const CLOSING = `)]}’”»›）］｝｠〉》」』】〕〗〙〟`;
const OPENING = `([{‘“«‹（［｛｟〈《「『【〔〖〘〝`;
const STOPS = `,.、。，．｡､`;
/** No line starts with these. */
const NOT_FIRST = setOf(
  `${CLOSING}${STOPS}:;!?/·・：；！？／‼⁇⁈⁉｣･` +
    `-‐–〜～゠` +
    `ーヽヾゝゞ々〻ｰ` +
    `ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶㇰㇱㇲㇳㇴㇵㇶㇷㇸㇹㇺㇻㇼㇽㇾㇿ` +
    `%‰°℃℉′″¢％￠㎜㎝㎞㎎㎏㏄㎡`,
);
/** No line ends with these. */
const NOT_LAST = setOf(`${OPENING}｢$£¥₩€#№＄￡￥￦＃`);
/** Runs of these are one mark. */
const RUNS = setOf('—―…‥─');
/** Straight quotes may open or close: nothing breaks beside one. */
const EITHER = setOf(`"'＂＇`);

export const isHangul = (letter: string) => HANGUL.test(letter);

/** A letter or mark of Korean, Japanese or Chinese. */
export const isEastAsian = (letter: string) =>
  HANGUL.test(letter) || SPACELESS.test(letter) || WIDE_MARK.test(letter);

/** Whether a line may end after `a` with `b` starting the next, in a text with Hangul in it or not. */
function mayBreak(
  a: string,
  b: string,
  breaks: LineBreaks,
  hangul: boolean,
): boolean {
  if (!isEastAsian(a) && !isEastAsian(b)) return false;
  if (JOINS_BEFORE.test(b) || a === '\u200d') return false;
  if (NOT_LAST.has(a) || NOT_FIRST.has(b)) return false;
  if (EITHER.has(a) || EITHER.has(b)) return false;
  if (RUNS.has(a) && a === b) return false;
  // Korean keeps its words whole, those in Chinese characters too.
  return breaks === 'letters' || !hangul;
}

/**
 * Where among `letters` (code points, no spaces) a line may break: the
 * number of letters before each place, in order.
 */
export function breakPlaces(
  letters: readonly string[],
  breaks: LineBreaks,
  hangul: boolean,
): number[] {
  const words = new Set(wordPlaces(letters));
  const places: number[] = [];
  for (let i = 1; i < letters.length; i++) {
    if (
      words.has(i) ||
      letters[i - 1] === ZERO_SPACE ||
      mayBreak(letters[i - 1], letters[i], breaks, hangul)
    ) {
      places.push(i);
    }
  }
  return places;
}

/**
 * How many of a word's `letters` to leave on a line it is too long for,
 * where `fits` do: back to the last place it may break anywhere, or all
 * that fit when there is none; at least one.
 */
export function cutAt(letters: readonly string[], fits: number): number {
  for (let at = Math.min(fits, letters.length - 1); at > 0; at--) {
    if (mayBreak(letters[at - 1], letters[at], 'letters', false)) return at;
  }
  const most = Math.max(1, fits);
  const text = letters.join('');
  if (!isComplex(text)) return most;
  // Between its clusters, never within one; the first whole when none fits.
  let at = 0;
  for (const cluster of clustersOf(text)) {
    const next = at + Array.from(cluster).length;
    if (next > most) return at || next;
    at = next;
  }
  return at;
}

const LATIN = /[A-Za-z0-9\u00c0-\u024f\u0370-\u03ff\u0400-\u04ff]/;

/** Whether two letters side by side are one of Korean, Japanese or Chinese and one Latin (or a digit). */
export const meetsLatin = (a: string, b: string) =>
  (LATIN.test(a) && (isHangul(b) || SPACELESS.test(b))) ||
  (LATIN.test(b) && (isHangul(a) || SPACELESS.test(a)));
