/*
 * A field counts a text in UTF-16 units, the document in letters (code
 * points): an emoji is two of the one and one of the other.
 */

const PAIRS = /[\ud800-\udbff][\udc00-\udfff]/;

/** The place in units of a place in letters. */
export const unitsAt = (text: string, letters: number) =>
  PAIRS.test(text)
    ? Array.from(text).slice(0, letters).join('').length
    : Math.min(letters, text.length);

/** The place in letters of a place in units. */
export const lettersAt = (text: string, units: number) =>
  PAIRS.test(text) ? Array.from(text.slice(0, units)).length : units;

/** What of `before` became what in `after`, in units: the caret stands right after what was typed. */
export function typedOver(before: string, after: string, caret: number) {
  let tail = after.length - caret;
  // Moved about in while it is composed: what comes after it isn't the text's yet.
  if (tail > before.length || !before.endsWith(after.slice(caret))) {
    tail = 0;
    const most = Math.min(before.length, after.length);
    while (tail < most && before.at(-1 - tail) === after.at(-1 - tail)) {
      tail += 1;
    }
  }
  const most = Math.min(before.length, after.length) - tail;
  let start = 0;
  while (start < most && before[start] === after[start]) start += 1;
  // Never through the middle of one letter.
  if (start && /[\ud800-\udbff]/.test(after[start - 1] ?? '')) start -= 1;
  return {
    start,
    end: before.length - tail,
    text: after.slice(start, after.length - tail),
  };
}

/** The line round a place, from break to break, in units: a book is long. */
function lineAt(text: string, units: number) {
  const from = units ? text.lastIndexOf('\n', units - 1) + 1 : 0;
  const next = text.indexOf('\n', units);
  return { from, to: next < 0 ? text.length : next };
}

/** The word at a place, in letters; the spaces there when it is on them. */
export function wordAt(text: string, at: number): [number, number] {
  const units = unitsAt(text, at);
  const { from, to } = lineAt(text, units);
  if (from === to) return [at, at];
  const line = text.slice(from, to);
  const found = new Intl.Segmenter(undefined, { granularity: 'word' })
    .segment(line)
    .containing(Math.min(units - from, line.length - 1));
  if (!found) return [at, at];
  const start = from + found.index;
  return [
    lettersAt(text, start),
    lettersAt(text, start + found.segment.length),
  ];
}

/** The line a place is in from break to break, with its break. */
export function paragraphAt(text: string, at: number): [number, number] {
  const { from, to } = lineAt(text, unitsAt(text, at));
  return [
    lettersAt(text, from),
    lettersAt(text, Math.min(text.length, to + 1)),
  ];
}

/** So many units round a place are looked at for where a letter ends. */
const ROUND = 64;

/** The place one letter on or back, as people count them: an accent, and an emoji of several, go whole. */
export function stepFrom(text: string, at: number, by: 1 | -1): number {
  const units = unitsAt(text, at);
  const base = Math.max(0, units - ROUND);
  let to = by > 0 ? text.length : 0;
  const near = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  for (const { index, segment } of near.segment(
    text.slice(base, units + ROUND),
  )) {
    const start = base + index;
    const end = start + segment.length;
    if (by > 0 && end > units) {
      to = end;
      break;
    }
    if (by < 0 && start < units) to = start;
  }
  return lettersAt(text, to);
}

/** The place nearest `at` that is between two letters as people count them. */
export function betweenLetters(text: string, at: number): number {
  const units = unitsAt(text, at);
  if (units <= 0 || units >= text.length) return at;
  const back = stepFrom(text, stepFrom(text, at, 1), -1);
  return Math.min(back, at);
}
