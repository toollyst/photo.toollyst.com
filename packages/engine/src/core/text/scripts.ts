/// <reference path="./bidi-js.d.ts" />
import bidiFactory from 'bidi-js';

/*
 * Writing that is more than a letter after a letter: read from the right
 * (Hebrew, Arabic), joined to what is beside it (Arabic, Syriac, N'Ko), or
 * put together from several characters (Devanagari, Thai …). Which way the
 * letters of a paragraph run is Unicode's Bidirectional Algorithm (UAX #9,
 * by bidi-js). Pure.
 */

const RIGHT_TO_LEFT =
  /[\u0590-\u08ff\u200f\u202b\u202e\u2067\ufb1d-\ufdff\ufe70-\ufefe\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;
/** Letters joined to those beside them: cutting a word between two takes their shape. */
const CURSIVE = /[\u0600-\u077f\u07c0-\u07ff\u0840-\u08ff]/;
/** Written with marks and letters that are set together: each of its clusters is one. */
const CLUSTERED =
  /[\u0590-\u08ff\u0900-\u109f\u1780-\u17ff\u1a20-\u1aaf\ua800-\ua8ff\ua980-\uaaff\uabc0-\uabff\ufb1d-\ufb4f\u{11000}-\u{11fff}]/u;
/** Written without spaces between words, which a dictionary tells: Thai, Lao, Myanmar, Khmer. */
const NO_SPACES = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff]/;

/** Whether some of a text is read from the right. */
export const readsFromRight = (text: string) => RIGHT_TO_LEFT.test(text);
export const isCursive = (text: string) => CURSIVE.test(text);
/** Whether a text's shapes come of more than its characters one by one. */
export const isComplex = (text: string) => CLUSTERED.test(text);

/** Which way a paragraph runs: by its first letter that runs any way, or as it is told. */
export const DIRECTIONS = ['auto', 'ltr', 'rtl'] as const;
export type Direction = (typeof DIRECTIONS)[number];

let segmenters: { grapheme: Intl.Segmenter; word: Intl.Segmenter } | null =
  null;
const segmenter = (granularity: 'grapheme' | 'word') => {
  segmenters ??= {
    grapheme: new Intl.Segmenter('en', { granularity: 'grapheme' }),
    word: new Intl.Segmenter('th', { granularity: 'word' }),
  };
  return segmenters[granularity];
};

/** A text in what is set one by one: its letters, or the clusters of writing that has them. */
export function clustersOf(text: string): string[] {
  if (!isComplex(text)) return Array.from(text);
  return Array.from(
    segmenter('grapheme').segment(text),
    ({ segment }) => segment,
  );
}

/** Where a word written without spaces may break: after so many of its `letters` (code points). */
export function wordPlaces(letters: readonly string[]): number[] {
  const text = letters.join('');
  if (!NO_SPACES.test(text)) return [];
  const places: number[] = [];
  let at = 0;
  let before = '';
  for (const { segment } of segmenter('word').segment(text)) {
    // A mark after a word goes with it; nothing starts a line with one.
    if (
      at &&
      NO_SPACES.test(before + segment) &&
      !/^[\p{P}\p{M}]/u.test(segment)
    ) {
      places.push(at);
    }
    at += Array.from(segment).length;
    before = segment.slice(-1);
  }
  return places;
}

let bidi: ReturnType<typeof bidiFactory> | null = null;

/**
 * How deep each letter (code point) of a paragraph is embedded: even runs
 * to the right, odd to the left; and the paragraph's own level.
 */
export function levelsOf(
  text: string,
  direction: Direction = 'auto',
): { base: 0 | 1; levels: number[] } {
  bidi ??= bidiFactory();
  const found = bidi.getEmbeddingLevels(
    text,
    direction === 'auto' ? undefined : direction,
  );
  const base = (found.paragraphs[0]?.level ?? (direction === 'rtl' ? 1 : 0)) as
    | 0
    | 1;
  const levels: number[] = [];
  let at = 0;
  for (const letter of text) {
    levels.push(found.levels[at]);
    at += letter.length;
  }
  return { base, levels };
}

/** The order parts of a line stand in from the left, by their levels (UAX #9, L2): which is first, second … */
export function visualOrder(levels: readonly number[]): number[] {
  const order = levels.map((_, i) => i);
  const odd = levels.filter((level) => level % 2);
  if (!odd.length) return order;
  for (let level = Math.max(...levels); level >= Math.min(...odd); level--) {
    for (let i = 0; i < order.length; i++) {
      if (levels[order[i]] < level) continue;
      let end = i;
      while (end + 1 < order.length && levels[order[end + 1]] >= level) end++;
      order.splice(i, end - i + 1, ...order.slice(i, end + 1).reverse());
      i = end;
    }
  }
  return order;
}

/* Joining (Unicode's ArabicShaping): which letters reach the one before and the one after. */

const MARK = /[\p{M}\p{Cf}]/u;
/** They join the letter before and never the one after: alef, dal, reh, waw and theirs. */
const ENDS =
  /[\u0622-\u0625\u0627\u0629\u062f-\u0632\u0648\u0671-\u0673\u0675-\u0677\u0688-\u0699\u06c0\u06c3-\u06cb\u06cd\u06cf\u06d2\u06d3\u06d5\u06ee\u06ef\u0710\u0715-\u0719\u071e\u0728\u072a\u072c\u072f\u074d\u0759-\u075b\u076b\u076c\u0771\u0773\u0774\u0778\u0779\u0840\u0846\u0847\u0849\u0854\u0867\u0869\u086a\u0870-\u0882\u088e\u08aa-\u08ac\u08ae\u08b1\u08b2\u08b9]/;
/** Letters that join none: hamza and high hamza, and what isn't a letter. */
const ALONE = /[\u0621\u0674\u06dd\u0856-\u0858\u08ad\u0887]/;
const TATWEEL = '\u0640';
export const JOINER = '\u200d';

const joinsOn = (letter: string) =>
  letter === TATWEEL ||
  letter === JOINER ||
  (isCursive(letter) &&
    /\p{L}/u.test(letter) &&
    !ENDS.test(letter) &&
    !ALONE.test(letter));
const joinsBack = (letter: string) =>
  joinsOn(letter) || (ENDS.test(letter) && isCursive(letter));

/** The last letter of a text that isn't a mark on one. */
const lastBase = (text: string) =>
  Array.from(text)
    .reverse()
    .find((letter) => !MARK.test(letter) || letter === JOINER);
const firstBase = (text: string) =>
  Array.from(text).find((letter) => !MARK.test(letter) || letter === JOINER);

/** Whether the end of one text and the start of the next are written joined. */
export function joinBetween(before: string, after: string): boolean {
  if (!isCursive(before) || !isCursive(after)) return false;
  const [a, b] = [lastBase(before), firstBase(after)];
  return !!a && !!b && joinsOn(a) && joinsBack(b);
}

/* Kashida: the join between two letters drawn longer, to fill a justified line. */

/** Where a word is drawn longer, the best first, as Arabic is set by hand: a place is after its letter. */
const KASHIDA: readonly ((
  letter: string,
  next: string,
  last: boolean,
  before: string | undefined,
) => boolean)[] = [
  // After a seen or a sad.
  (letter) => /[\u0633-\u0636\u069a-\u069e\u06fa\u06fb]/.test(letter),
  // Before a teh marbuta, heh or dal that ends the word.
  (_, next, last) =>
    last && /[\u0629\u0647\u06c1\u06be\u062f\u0630]/.test(next),
  // Before an alef, tah, lam, kaf or gaf that ends it.
  (_, next, last) =>
    last &&
    /[\u0622\u0623\u0625\u0627\u0637\u0638\u0644\u0643\u06a9\u06af]/.test(next),
  // Before a reh or yeh after a beh within a word.
  (letter, next, _, before) =>
    /[\u0628\u062a\u062b\u0646\u064a\u06cc]/.test(letter) &&
    /[\u0631\u0632\u064a\u0649\u06cc]/.test(next) &&
    before !== undefined,
  // Before a waw, ain, qaf or feh that ends it.
  (_, next, last) => last && /[\u0648\u0639\u063a\u0642\u0641]/.test(next),
  // Before the last that is joined.
  (_, __, last) => last,
  () => true,
];

/**
 * Where a word may be drawn longer: after so many of its letters (code
 * points), marks with them. Null when none of it is joined, or a lam would
 * be taken from its alef.
 */
export function kashidaPlace(word: string): number | null {
  const letters = Array.from(word);
  const bases = letters.flatMap((letter, at) =>
    MARK.test(letter) ? [] : [{ letter, at }],
  );
  const places = bases.slice(0, -1).flatMap(({ letter }, i) => {
    const next = bases[i + 1];
    if (!joinsOn(letter) || !joinsBack(next.letter)) return [];
    if (letter === TATWEEL || next.letter === TATWEEL) return [];
    if (letter === '\u0644' && /[\u0622\u0623\u0625\u0627]/.test(next.letter)) {
      return [];
    }
    const last = i + 2 === bases.length;
    const rank = KASHIDA.findIndex((fits) =>
      fits(letter, next.letter, last, bases[i - 1]?.letter),
    );
    return [{ at: next.at, rank }];
  });
  // Of those as good, the last in the word.
  return (
    places.reduce<{ at: number; rank: number } | null>(
      (best, place) => (best && best.rank < place.rank ? best : place),
      null,
    )?.at ?? null
  );
}

/** A word drawn longer by `count` tatweels at `place`. */
export function withKashida(word: string, place: number, count: number) {
  const letters = Array.from(word);
  letters.splice(place, 0, TATWEEL.repeat(count));
  return letters.join('');
}
export const KASHIDA_LETTER = TATWEEL;
