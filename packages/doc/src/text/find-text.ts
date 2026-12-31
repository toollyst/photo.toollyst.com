import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { isStepLocked, isStepOn } from '../read';
import { editText } from './text-style';

/*
 * The document's text as a whole, as Illustrator's Edit › Find and
 * Replace and Check Spelling (and Photoshop's Find and Replace Text and
 * Check Spelling) see it: every text layer that shows and is not locked,
 * top to bottom. Places are letters (code points) of a layer's text, from
 * 0, the end not included. Replacing goes through `editText`, so the
 * styles of the letters around stay as they are. The words a speller is
 * asked about are found here; the speller (a dictionary) is the window's.
 */

const TEXT_TOOL = 'layer:text';

/** Some letters of one text layer. */
export type TextPlace = { stepId: string; start: number; end: number };

export type FindOptions = {
  /** Upper and lower case count as different (false). */
  matchCase?: boolean;
  /** Only where it is a word of its own, not inside a longer one (false). */
  wholeWord?: boolean;
};

/** The text layers searched, top to bottom: shown and not locked. */
function textSteps(photo: PhotoDocument): Step[] {
  return photo.steps
    .filter(
      (step) =>
        step.toolId === TEXT_TOOL &&
        isStepOn(photo, step) &&
        !isStepLocked(photo, step),
    )
    .reverse();
}

const letterOrDigit = /[\p{L}\p{M}\p{N}]/u;

/** A letter as it compares: lowered when case doesn't count (and lowering keeps it one letter). */
const folded = (letter: string, matchCase: boolean) => {
  if (matchCase) return letter;
  const lower = letter.toLowerCase();
  return Array.from(lower).length === 1 ? lower : letter;
};

/** Where `find` is in `text`, as letter ranges, none overlapping. */
export function placesIn(
  text: string,
  find: string,
  { matchCase = false, wholeWord = false }: FindOptions = {},
): { start: number; end: number }[] {
  const letters = Array.from(text).map((each) => folded(each, matchCase));
  const wanted = Array.from(find).map((each) => folded(each, matchCase));
  const found: { start: number; end: number }[] = [];
  if (!wanted.length) return found;
  for (let at = 0; at + wanted.length <= letters.length; at++) {
    if (!wanted.every((letter, k) => letters[at + k] === letter)) continue;
    const end = at + wanted.length;
    if (
      wholeWord &&
      ((at > 0 && letterOrDigit.test(letters[at - 1])) ||
        (end < letters.length && letterOrDigit.test(letters[end])))
    ) {
      continue;
    }
    found.push({ start: at, end });
    at = end - 1;
  }
  return found;
}

/** Every place `find` is in the document's text, top layer first. */
export function findText(
  photo: PhotoDocument,
  find: string,
  options: FindOptions = {},
): TextPlace[] {
  return textSteps(photo).flatMap((step) =>
    placesIn(String(step.values.text ?? ''), find, options).map((place) => ({
      stepId: step.id,
      ...place,
    })),
  );
}

/**
 * `find` replaced by `replacement` everywhere in the document's text (Change
 * All), or only in `stepIds`: one edit, one undo; the result is how many
 * were replaced. Null when it is nowhere.
 */
export function replaceText(
  photo: PhotoDocument,
  find: string,
  replacement: string,
  { stepIds, ...options }: FindOptions & { stepIds?: string[] } = {},
): Edit<number> | null {
  let now = photo;
  let count = 0;
  for (const step of textSteps(photo)) {
    if (stepIds && !stepIds.includes(step.id)) continue;
    const places = placesIn(String(step.values.text ?? ''), find, options);
    // From the end, so the places before stay where they are.
    for (const { start, end } of places.reverse()) {
      const made = editText(now, step.id, start, end, replacement);
      if (!made) continue;
      now = { ...now, steps: made.steps };
      count += 1;
    }
  }
  if (!count) return null;
  return {
    label: 'Replace text',
    steps: now.steps,
    selection: photo.selection,
    result: count,
  };
}

/** What tells right spellings from wrong: a dictionary, as the window loads one. */
export type Speller = {
  correct(word: string): boolean;
  suggest(word: string): string[];
};

export type SpellingOptions = {
  /** Words the person taught it, right as they are. */
  learned?: readonly string[];
  /** Words in capitals only (an acronym, a heading) left alone (true). */
  ignoreUppercase?: boolean;
  /** A word said twice in a row ("the the") found too (true). */
  repeated?: boolean;
  /** The most suggestions for each (5). */
  suggestions?: number;
};

/** A word spelled wrong, or said twice: where, and what it might be. */
export type Misspelling = TextPlace & {
  word: string;
  suggestions: string[];
  /** The same word right before it: Illustrator's Find Repeated Words. */
  repeated?: boolean;
};

const WORD = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu;

/** The words of a text, as letter ranges: letters, an apostrophe inside one. */
export function wordsOf(
  text: string,
): { start: number; end: number; word: string }[] {
  const words: { start: number; end: number; word: string }[] = [];
  let letters = 0;
  let last = 0;
  for (const match of text.matchAll(WORD)) {
    const at = match.index ?? 0;
    letters += Array.from(text.slice(last, at)).length;
    const length = Array.from(match[0]).length;
    words.push({ start: letters, end: letters + length, word: match[0] });
    letters += length;
    last = at + match[0].length;
  }
  return words;
}

/**
 * The document's words a speller says are wrong (and words said twice in
 * a row), top layer first, each with what it might be. A word the person
 * taught it is right in any case it is written in.
 */
export function checkSpelling(
  photo: PhotoDocument,
  speller: Speller,
  {
    learned = [],
    ignoreUppercase = true,
    repeated = true,
    suggestions = 5,
  }: SpellingOptions = {},
): Misspelling[] {
  const taught = new Set(learned.map((word) => word.toLowerCase()));
  const asked = new Map<string, Misspelling['suggestions'] | null>();
  /** What a word might be; null when it is right. */
  const wrong = (word: string) => {
    if (taught.has(word.toLowerCase())) return null;
    if (ignoreUppercase && word === word.toUpperCase() && word.length > 1) {
      return null;
    }
    const plain = word.replace(/’/g, "'");
    if (!asked.has(plain)) {
      asked.set(
        plain,
        speller.correct(plain)
          ? null
          : speller.suggest(plain).slice(0, Math.max(0, suggestions)),
      );
    }
    return asked.get(plain) ?? null;
  };
  const found: Misspelling[] = [];
  for (const step of textSteps(photo)) {
    const text = String(step.values.text ?? '');
    const words = wordsOf(text);
    words.forEach(({ start, end, word }, index) => {
      const before = words[index - 1];
      const between = before
        ? Array.from(text).slice(before.end, start).join('')
        : '';
      if (
        repeated &&
        before &&
        before.word.toLowerCase() === word.toLowerCase() &&
        /^[^\S\n]+$/.test(between)
      ) {
        found.push({
          stepId: step.id,
          start: before.end,
          end,
          word,
          suggestions: [''],
          repeated: true,
        });
        return;
      }
      const might = wrong(word);
      if (might) {
        found.push({ stepId: step.id, start, end, word, suggestions: might });
      }
    });
  }
  return found;
}
