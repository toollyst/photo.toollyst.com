import { mixFonts, replaceInMix, type Size, type TextRun } from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { isStepLocked } from '../read';
import { atTheirSizes, editTextAt, type LettersChange } from './text-style';

/*
 * Illustrator's Type menu on the words of a document: Change Case,
 * Smart Punctuation and Find Font. Each works on the text layers (all
 * unlocked ones, or `stepIds`), letters changed through `editTextAt` so the
 * styles of the letters around stay; one undo.
 */

const TEXT_TOOL = 'layer:text';

/** The unlocked text layers, or those of `stepIds`. */
function textSteps(photo: PhotoDocument, stepIds?: readonly string[]) {
  return photo.steps.filter(
    (step) =>
      step.toolId === TEXT_TOOL &&
      !isStepLocked(photo, step) &&
      (!stepIds || stepIds.includes(step.id)),
  );
}

export type SomeLetters = {
  /** Only these letters of each text. */
  range?: { start: number; end: number };
  /** The photo's size: the letters are left as big as they were. */
  frame?: Size;
};

/**
 * The changes made to each layer's text, from the last so the places
 * before stay. One edit; the result is how many layers changed. Null
 * when none did.
 */
function changeTexts(
  photo: PhotoDocument,
  stepIds: readonly string[] | undefined,
  label: string,
  { range, frame }: SomeLetters,
  changesOf: (text: string) => LettersChange[],
): Edit<number> | null {
  let now = photo;
  let count = 0;
  for (const step of textSteps(photo, stepIds)) {
    const changes = changesOf(String(step.values.text ?? '')).filter(
      ({ start, end }) => !range || (start >= range.start && end <= range.end),
    );
    if (!changes.length) continue;
    const made = editTextAt(now, step.id, changes);
    if (made) now = { ...now, steps: made.steps };
    count += 1;
  }
  if (!count) return null;
  return atTheirSizes(
    photo,
    { label, steps: now.steps, selection: photo.selection, result: count },
    frame,
  );
}

/** Illustrator's Change Case: every letter, the first of each word, or of each sentence. */
export type TextCase = 'upper' | 'lower' | 'title' | 'sentence';

const isLetter = (letter: string) => /\p{L}/u.test(letter);

/** A text in `to` case, letter by letter (a letter that cases to more stays one change). */
function cased(text: string, to: TextCase): string[] {
  const letters = Array.from(text);
  let wordStart = true;
  let sentenceStart = true;
  return letters.map((letter) => {
    const first = to === 'title' ? wordStart : sentenceStart;
    if (isLetter(letter)) {
      wordStart = false;
      sentenceStart = false;
    } else if (/[.!?]/.test(letter)) {
      sentenceStart = true;
      wordStart = true;
    } else if (/[\s\-–—/]/u.test(letter)) {
      wordStart = true;
    }
    if (!isLetter(letter)) return letter;
    if (to === 'upper') return letter.toUpperCase();
    if (to === 'lower') return letter.toLowerCase();
    return first ? letter.toUpperCase() : letter.toLowerCase();
  });
}

/**
 * Illustrator's Type › Change Case on the text layers (all unlocked, or
 * `stepIds`): UPPERCASE, lowercase, Title Case or Sentence case of the
 * letters themselves (not their look, as All Caps is), each letter's
 * style kept. One undo; how many layers changed. Null when none would.
 */
export function changeCase(
  photo: PhotoDocument,
  to: TextCase,
  stepIds?: readonly string[],
  some: SomeLetters = {},
): Edit<number> | null {
  return changeTexts(photo, stepIds, 'Change case', some, (text) => {
    const letters = Array.from(text);
    return cased(text, to).flatMap((letter, start) =>
      letter === letters[start]
        ? []
        : [{ start, end: start + 1, text: letter }],
    );
  });
}

/** Writings with digits of their own, by their zero. */
const ZEROS = {
  latin: 0x30,
  arabic: 0x660,
  persian: 0x6f0,
  devanagari: 0x966,
} as const;
export type Digits = keyof typeof ZEROS;
export const DIGITS = Object.keys(ZEROS) as Digits[];

/** A digit's worth in any of them; null for any other letter. */
function digitOf(letter: string): number | null {
  const code = letter.codePointAt(0) ?? 0;
  for (const zero of Object.values(ZEROS)) {
    if (code >= zero && code <= zero + 9) return code - zero;
  }
  return null;
}
export const hasDigits = (text: string) =>
  Array.from(text).some((letter) => digitOf(letter) !== null);

/**
 * The digits of the text layers' letters (all unlocked, or `stepIds`) in
 * another writing's: 12 as ١٢. One undo; how many layers changed. Null
 * when none would.
 */
export const changeDigits = (
  photo: PhotoDocument,
  to: Digits,
  stepIds?: readonly string[],
  some: SomeLetters = {},
): Edit<number> | null =>
  changeTexts(photo, stepIds, 'Change digits', some, (text) =>
    Array.from(text).flatMap((letter, start) => {
      const digit = digitOf(letter);
      const own =
        digit === null ? letter : String.fromCodePoint(ZEROS[to] + digit);
      return own === letter ? [] : [{ start, end: start + 1, text: own }];
    }),
  );

/** What Smart Punctuation changes (all when left out). */
export type SmartPunctuation = {
  /** Straight quotes curled: “ ” ‘ ’, an apostrophe ’. */
  quotes?: boolean;
  /** -- an en dash –, --- an em dash —. */
  dashes?: boolean;
  /** ... an ellipsis …. */
  ellipses?: boolean;
  /** 1/2, 1/4, 3/4 as ½ ¼ ¾. */
  fractions?: boolean;
  /** Spaces after a full stop made one. */
  spaces?: boolean;
};

const FRACTIONS: Record<string, string> = {
  '1/2': '½',
  '1/4': '¼',
  '3/4': '¾',
  '1/3': '⅓',
  '2/3': '⅔',
  '1/8': '⅛',
  '3/8': '⅜',
  '5/8': '⅝',
  '7/8': '⅞',
};

/** The changes Smart Punctuation makes to a text, as letter ranges. */
export function punctuated(
  text: string,
  {
    quotes = true,
    dashes = true,
    ellipses = true,
    fractions = true,
    spaces = true,
  }: SmartPunctuation = {},
): LettersChange[] {
  const letters = Array.from(text);
  const changes: LettersChange[] = [];
  const word = (letter: string | undefined) =>
    letter !== undefined && /[\p{L}\p{N}]/u.test(letter);
  const seq = (at: number, of: string) =>
    Array.from(of).every((letter, k) => letters[at + k] === letter);
  for (let at = 0; at < letters.length; at++) {
    const letter = letters[at];
    const before = letters[at - 1];
    if (quotes && letter === '"') {
      // Opening after a space, a bracket or the start; closing otherwise.
      const opens = before === undefined || /[\s([{“‘—–-]/u.test(before);
      changes.push({ start: at, end: at + 1, text: opens ? '“' : '”' });
      continue;
    }
    if (quotes && letter === "'") {
      const opens =
        (before === undefined || /[\s([{“—–-]/u.test(before)) &&
        !/\d/.test(letters[at + 1] ?? '');
      changes.push({
        start: at,
        end: at + 1,
        text: opens && !word(before) ? '‘' : '’',
      });
      continue;
    }
    if (dashes && seq(at, '---')) {
      changes.push({ start: at, end: at + 3, text: '—' });
      at += 2;
      continue;
    }
    if (dashes && seq(at, '--')) {
      changes.push({ start: at, end: at + 2, text: '–' });
      at += 1;
      continue;
    }
    if (ellipses && seq(at, '...')) {
      changes.push({ start: at, end: at + 3, text: '…' });
      at += 2;
      continue;
    }
    if (fractions && /\d/.test(letter) && !/\d/.test(before ?? '')) {
      const of = Object.keys(FRACTIONS).find(
        (each) => seq(at, each) && !/\d/.test(letters[at + 3] ?? ''),
      );
      if (of) {
        changes.push({ start: at, end: at + 3, text: FRACTIONS[of] });
        at += 2;
        continue;
      }
    }
    if (spaces && (letter === '.' || letter === '!' || letter === '?')) {
      let end = at + 1;
      while (letters[end] === ' ') end += 1;
      if (end - at > 2) {
        changes.push({ start: at + 2, end, text: '' });
        at = end - 1;
      }
    }
  }
  return changes;
}

/**
 * Illustrator's Type › Smart Punctuation on the text layers (all
 * unlocked, or `stepIds`): curled quotes, en and em dashes, ellipses,
 * fractions, one space after a full stop. One undo; how many layers
 * changed. Null when none would.
 */
export function smartPunctuation(
  photo: PhotoDocument,
  options: SmartPunctuation = {},
  stepIds?: readonly string[],
  some: SomeLetters = {},
): Edit<number> | null {
  return changeTexts(photo, stepIds, 'Smart punctuation', some, (text) =>
    punctuated(text, options),
  );
}

/** A font the document's text is set in, and the text layers that use it. */
export type UsedFont = { font: string; stepIds: string[] };

const runsOf = (step: Step) =>
  Array.isArray(step.values.runs) ? (step.values.runs as TextRun[]) : [];

/**
 * Illustrator's Find Font: every font the text layers are set in (their
 * own, and their letters' runs'), most used first.
 */
export function fontsInText(photo: PhotoDocument): UsedFont[] {
  const used = new Map<string, Set<string>>();
  const note = (font: unknown, stepId: string) => {
    if (typeof font !== 'string' || !font) return;
    const ids = used.get(font) ?? new Set<string>();
    ids.add(stepId);
    used.set(font, ids);
  };
  for (const step of photo.steps) {
    if (step.toolId !== TEXT_TOOL) continue;
    note(step.values.font ?? 'sans', step.id);
    for (const { font, mix } of [step.values, ...runsOf(step)]) {
      for (const each of [font, ...mixFonts(mix)]) note(each, step.id);
    }
  }
  return [...used]
    .map(([font, ids]) => ({ font, stepIds: [...ids] }))
    .sort((a, b) => b.stepIds.length - a.stepIds.length);
}

/**
 * Illustrator's Find Font › Change All: text set in `from` (a layer's
 * font, or its letters') set in `to` instead, on the unlocked text
 * layers or `stepIds`. One undo; how many layers changed. Null when none
 * uses it.
 */
export function replaceFont(
  photo: PhotoDocument,
  from: string,
  to: string,
  stepIds?: readonly string[],
  frame?: Size,
): Edit<number> | null {
  if (!from || !to || from === to) return null;
  const changed = new Set<string>();
  const steps = photo.steps.map((step) => {
    if (!textSteps(photo, stepIds).includes(step)) return step;
    const { values } = step;
    const own = (values.font ?? 'sans') === from;
    const mixedIn = mixFonts(values.mix).includes(from);
    const runs = runsOf(step);
    const isIn = (run: TextRun) =>
      run.font === from || mixFonts(run.mix).includes(from);
    const inRuns = runs.some(isIn);
    if (!own && !mixedIn && !inRuns) return step;
    changed.add(step.id);
    return {
      ...step,
      values: {
        ...step.values,
        ...(own ? { font: to } : {}),
        ...(mixedIn ? { mix: replaceInMix(values.mix, from, to) } : {}),
        ...(inRuns
          ? {
              runs: runs.map((run) =>
                isIn(run)
                  ? {
                      ...run,
                      ...(run.font === from ? { font: to } : {}),
                      ...(run.mix
                        ? { mix: replaceInMix(run.mix, from, to) }
                        : {}),
                    }
                  : run,
              ),
            }
          : {}),
      },
    };
  });
  if (!changed.size) return null;
  return atTheirSizes(
    photo,
    {
      label: 'Replace font',
      steps,
      selection: photo.selection,
      result: changed.size,
    },
    frame,
  );
}
