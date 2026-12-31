/*
 * Full-width punctuation (「」（）、。) fills half its square, the rest is
 * blank: set as it is, blanks pile up where marks meet and at a line's
 * edges. How much of it each keeps (jlreq 3.1.2–3.1.4). Pure.
 */

/** Marks as they are; closed up where they meet and at a line's edges; or each in half its square. */
export const WIDE_MARKS = ['full', 'trim', 'half'] as const;
export type WideMarks = (typeof WIDE_MARKS)[number];

const setOf = (letters: string) => new Set(Array.from(letters));
/** Blank in the first half. */
const OPENS = setOf('（［｛｟〈《「『【〔〖〘〝');
/** Blank in the second half. */
const CLOSES = setOf('）］｝｠〉》」』】〕〗〙〟、。，．');

/** The blank half of a mark: before its ink, after it, or null. */
export const blankOf = (letter: string): 'before' | 'after' | null =>
  OPENS.has(letter) ? 'before' : CLOSES.has(letter) ? 'after' : null;

/** Beside a mark's blank these are room enough: a space, and narrow stops (》, and 」. in Korean). */
const SPACE = /\s/;
const NARROW_STOPS = setOf(',.!?:;)]}’”');

/**
 * Whether a letter's blank between `before` and `after` is closed up: every
 * mark's when all are half; else beside a space or a narrow stop, and one
 * mark's of two that meet (the later's before its ink, unless only the
 * first has one).
 */
export function closesUp(
  letter: string,
  { before, after }: { before?: string; after?: string },
  marks: WideMarks,
): boolean {
  const blank = blankOf(letter);
  if (!blank || marks === 'full') return false;
  if (marks === 'half') return true;
  // 」「 and （「 give up the later's; 」。 and 」」 the first's.
  return blank === 'before'
    ? before !== undefined && (SPACE.test(before) || blankOf(before) !== null)
    : after !== undefined &&
        (SPACE.test(after) ||
          NARROW_STOPS.has(after) ||
          blankOf(after) === 'after');
}
