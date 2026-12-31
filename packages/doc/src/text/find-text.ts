import {
  type Size,
  type SpellingLanguage,
  spellingLanguageOf,
} from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { isStepLocked, isStepOn } from '../read';
import { atTheirSizes, editTextAt } from './text-style';

/*
 * The document's text as a whole, as Illustrator's Edit › Find and
 * Replace and Check Spelling (and Photoshop's Find and Replace Text and
 * Check Spelling) see it: every text layer that shows and is not locked,
 * top to bottom. Places are letters (code points) of a layer's text, from
 * 0, the end not included. Replacing goes through `editTextAt`, so the
 * styles of the letters around stay as they are. The words a speller is
 * asked about are found here; the speller (dictionaries) is the window's.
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
 * `replacement` where each of `places` is, as `findText` or a misspelling
 * has them, the letters round them as they were set, and as big when
 * `frame` (the photo's size) is given. One edit, one undo; the result is
 * how many were replaced.
 */
export function replacePlaces(
  photo: PhotoDocument,
  places: readonly TextPlace[],
  replacement: string,
  frame?: Size,
): Edit<number> | null {
  let now = photo;
  let count = 0;
  for (const id of new Set(places.map(({ stepId }) => stepId))) {
    const own = places.filter(({ stepId }) => stepId === id);
    const made = editTextAt(
      now,
      id,
      own.map(({ start, end }) => ({ start, end, text: replacement })),
    );
    if (!made) continue;
    now = { ...now, steps: made.steps };
    count += own.length;
  }
  if (!count) return null;
  return atTheirSizes(
    photo,
    {
      label: 'Replace text',
      steps: now.steps,
      selection: photo.selection,
      result: count,
    },
    frame,
  );
}

/**
 * `find` replaced by `replacement` everywhere in the document's text (Change
 * All), or only in `stepIds`: one edit, one undo; the result is how many
 * were replaced. Null when it is nowhere.
 */
export const replaceText = (
  photo: PhotoDocument,
  find: string,
  replacement: string,
  {
    stepIds,
    frame,
    ...options
  }: FindOptions & { stepIds?: string[]; frame?: Size } = {},
): Edit<number> | null =>
  replacePlaces(
    photo,
    findText(photo, find, options).filter(
      ({ stepId }) => !stepIds || stepIds.includes(stepId),
    ),
    replacement,
    frame,
  );

/** What tells right spellings from wrong: dictionaries, as the window has them. */
export type Speller = {
  /** Which of these words are wrong, one answer each. */
  wrong(
    words: readonly string[],
    language: SpellingLanguage,
  ): Promise<boolean[]>;
  /** What a wrong word might be, the likeliest first. */
  suggest(word: string, language: SpellingLanguage): Promise<string[]>;
};

export type SpellingOptions = {
  /** What words in the letters of several languages are checked in ("en-us"); others go by their letters. */
  language?: SpellingLanguage;
  /** Words the person taught it, right as they are. */
  learned?: readonly string[];
  /** Words in capitals only (an acronym, a heading) left alone (true). */
  ignoreUppercase?: boolean;
  /** A word said twice in a row ("the the") found too (true). */
  repeated?: boolean;
  /** The most suggestions for each (5); none are looked for at 0. */
  suggestions?: number;
};

/** A word spelled wrong, or said twice: where, and what it might be. */
export type Misspelling = TextPlace & {
  word: string;
  language: SpellingLanguage;
  suggestions: string[];
  /** The same word right before it: Illustrator's Find Repeated Words. */
  repeated?: boolean;
};

const WORD = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu;
/** Korean's part of a word and the rest: what is said of "AI" in "AI가" is none of its spelling. */
const PARTS = /\p{Script=Hangul}+|[^\p{Script=Hangul}]+/gu;
/** An address, a handle or a tag: no words of a language. */
const NAMED = /[@#]|:\/\/|[\p{L}\p{N}]\.[\p{L}]{2,}/u;
const DIGIT = /\p{N}/u;
const HANGUL = /\p{Script=Hangul}/u;

/**
 * The words of a text, as letter ranges: letters, an apostrophe inside one.
 * What hangs on a number or on foreign letters (3D, "AI가"), and the parts of
 * an address, are none.
 */
export function wordsOf(
  text: string,
): { start: number; end: number; word: string }[] {
  const words: { start: number; end: number; word: string }[] = [];
  let letters = 0;
  let last = 0;
  for (const token of text.matchAll(/\S+/gu)) {
    if (NAMED.test(token[0])) continue;
    for (const match of token[0].matchAll(WORD)) {
      for (const part of match[0].matchAll(PARTS)) {
        const at = token.index + match.index + part.index;
        const before = text.slice(0, at).at(-1) ?? '';
        const after = text[at + part[0].length] ?? '';
        if (DIGIT.test(before) || DIGIT.test(after)) continue;
        if (HANGUL.test(part[0]) && /\p{L}/u.test(before)) continue;
        letters += Array.from(text.slice(last, at)).length;
        const length = Array.from(part[0]).length;
        words.push({ start: letters, end: letters + length, word: part[0] });
        letters += length;
        last = at + part[0].length;
      }
    }
  }
  return words;
}

/** A word as a dictionary has it. */
const plainOf = (word: string) => word.normalize('NFC').replace(/’/g, "'");

/**
 * The document's words a speller says are wrong (and words said twice in
 * a row), top layer first, each with what it might be. A word the person
 * taught it is right in any case it is written in.
 */
export async function checkSpelling(
  photo: PhotoDocument,
  speller: Speller,
  {
    language: chosen = 'en-us',
    learned = [],
    ignoreUppercase = true,
    repeated = true,
    suggestions = 5,
  }: SpellingOptions = {},
): Promise<Misspelling[]> {
  const taught = new Set(learned.map((word) => plainOf(word).toLowerCase()));
  const passed = (word: string) =>
    taught.has(word.toLowerCase()) ||
    (ignoreUppercase &&
      word.length > 1 &&
      word === word.toUpperCase() &&
      word !== word.toLowerCase());
  const texts = textSteps(photo).map((step) => {
    const text = String(step.values.text ?? '');
    return { step, letters: Array.from(text), words: wordsOf(text) };
  });
  // Each word once, by the dictionary it is looked up in.
  const asked = new Map<SpellingLanguage, Set<string>>();
  for (const { words } of texts) {
    for (const { word } of words) {
      const plain = plainOf(word);
      const language = spellingLanguageOf(plain, chosen);
      if (!language || passed(plain)) continue;
      const own = asked.get(language) ?? new Set();
      asked.set(language, own.add(plain));
    }
  }
  const wrong = new Map<string, string[]>();
  await Promise.all(
    [...asked].map(async ([language, own]) => {
      const words = [...own];
      const answers = await speller.wrong(words, language);
      await Promise.all(
        words.map(async (word, index) => {
          if (!answers[index]) return;
          wrong.set(
            word,
            suggestions > 0
              ? (await speller.suggest(word, language)).slice(0, suggestions)
              : [],
          );
        }),
      );
    }),
  );
  const found: Misspelling[] = [];
  for (const { step, letters, words } of texts) {
    words.forEach(({ start, end, word }, index) => {
      const plain = plainOf(word);
      const language = spellingLanguageOf(plain, chosen);
      const before = words[index - 1];
      if (
        repeated &&
        before &&
        plainOf(before.word).toLowerCase() === plain.toLowerCase() &&
        /^[^\S\n]+$/.test(letters.slice(before.end, start).join(''))
      ) {
        found.push({
          stepId: step.id,
          start: before.end,
          end,
          word,
          language: language ?? chosen,
          suggestions: [''],
          repeated: true,
        });
        return;
      }
      const might = language && !passed(plain) ? wrong.get(plain) : undefined;
      if (language && might) {
        found.push({
          stepId: step.id,
          start,
          end,
          word,
          language,
          suggestions: might,
        });
      }
    });
  }
  return found;
}
