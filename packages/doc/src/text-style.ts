import {
  type CharacterStyle,
  normalizeRuns,
  PARAGRAPH_KEYS,
  type ParagraphStyle,
  RUN_KEYS,
  spliceRuns,
  styleRuns,
  type TextRun,
} from '@photo/engine';

import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';

/*
 * Styles on parts of a text, as Photoshop's Character and Paragraph panels
 * set them on the letters selected: a font, size, color, underline … on a
 * range of letters, and align, indents and spaces on whole paragraphs. The
 * text is edited in place too, its styles moving with its letters. Ranges
 * count characters (code points), from 0, the end not included. Each edit's
 * result is true.
 */

const TEXT_TOOL = 'layer:text';

/** Each setting set to a value, or null to take it away there. */
export type StyleChange<T> = { [K in keyof T]?: T[K] | null };

const textStep = (photo: PhotoDocument, stepId: string) => {
  const step = photo.steps.find((each) => each.id === stepId);
  return step?.toolId === TEXT_TOOL ? step : undefined;
};

const lettersOf = (step: Step) => Array.from(String(step.values.text ?? ''));
const runsOf = (step: Step): TextRun[] =>
  Array.isArray(step.values.runs) ? (step.values.runs as TextRun[]) : [];

/** The same runs, as stored: whether an edit changes them. */
const sameRuns = (a: TextRun[], b: TextRun[]) =>
  JSON.stringify(a) === JSON.stringify(b);

/** A text step with new values, as one edit; null when nothing changes. */
function withValues(
  photo: PhotoDocument,
  step: Step,
  values: Step['values'],
  label: string,
): Edit<true> | null {
  const next = { ...step.values, ...values };
  if (
    sameRuns(runsOf({ ...step, values: next }), runsOf(step)) &&
    next.text === step.values.text
  ) {
    return null;
  }
  return {
    label,
    steps: photo.steps.map((each) =>
      each.id === step.id ? { ...each, values: next } : each,
    ),
    selection: photo.selection,
    result: true,
  };
}

/** Where `find` is in a text step's text: each place, as letter ranges. */
export function findInText(
  photo: PhotoDocument,
  stepId: string,
  find: string,
): { start: number; end: number }[] {
  const step = textStep(photo, stepId);
  if (!step || !find) return [];
  const text = String(step.values.text ?? '');
  const length = Array.from(find).length;
  const found: { start: number; end: number }[] = [];
  let from = 0;
  for (;;) {
    const at = text.indexOf(find, from);
    if (at < 0) break;
    const start = Array.from(text.slice(0, at)).length;
    found.push({ start, end: start + length });
    from = at + find.length;
  }
  return found;
}

/** The ranges clamped to a text of `length` letters, empty ones left out. */
const within = (ranges: { start: number; end: number }[], length: number) =>
  ranges
    .map(({ start, end }) => ({
      start: Math.max(0, Math.min(length, Math.round(start))),
      end: Math.max(0, Math.min(length, Math.round(end))),
    }))
    .filter(({ start, end }) => end > start);

/**
 * Character settings on letters of a text step: `ranges` of it (all of it
 * when empty). Null when the step is not text or nothing changes.
 */
export function styleText(
  photo: PhotoDocument,
  stepId: string,
  ranges: { start: number; end: number }[],
  style: StyleChange<CharacterStyle>,
): Edit<true> | null {
  const step = textStep(photo, stepId);
  if (!step) return null;
  const length = lettersOf(step).length;
  const change = Object.fromEntries(
    Object.entries(style).filter(
      ([key, value]) =>
        value !== undefined &&
        RUN_KEYS.includes(key as never) &&
        !PARAGRAPH_KEYS.includes(key as never),
    ),
  );
  if (!Object.keys(change).length) return null;
  let runs = runsOf(step);
  const targets = ranges.length
    ? within(ranges, length)
    : [{ start: 0, end: length }];
  for (const { start, end } of targets) {
    runs = styleRuns(runs, start, end, change);
  }
  return withValues(photo, step, { runs }, 'Character settings');
}

/** The letter ranges of a text's paragraphs, each with the line break after it. */
function paragraphRanges(letters: string[]): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let start = 0;
  letters.forEach((letter, at) => {
    if (letter === '\n') {
      out.push({ start, end: at + 1 });
      start = at + 1;
    }
  });
  out.push({ start, end: letters.length });
  return out;
}

/**
 * Paragraph settings on paragraphs of a text step, by their number from 0
 * (all of them when empty). An empty paragraph keeps its settings on its
 * line break. Null when the step is not text or nothing changes.
 */
export function styleParagraphs(
  photo: PhotoDocument,
  stepId: string,
  paragraphs: number[],
  style: StyleChange<ParagraphStyle>,
): Edit<true> | null {
  const step = textStep(photo, stepId);
  if (!step) return null;
  const change = Object.fromEntries(
    Object.entries(style).filter(
      ([key, value]) =>
        value !== undefined && PARAGRAPH_KEYS.includes(key as never),
    ),
  );
  if (!Object.keys(change).length) return null;
  const all = paragraphRanges(lettersOf(step));
  const chosen = paragraphs.length
    ? [...new Set(paragraphs)].flatMap((index) => all[index] ?? [])
    : all;
  let runs = runsOf(step);
  for (const { start, end } of chosen) {
    // A paragraph with no letters after the last line break has no letter to hold it.
    if (end > start) runs = styleRuns(runs, start, end, change);
  }
  return withValues(photo, step, { runs }, 'Paragraph settings');
}

/**
 * Letters [start, end) of a text step replaced by `text` (an insert when
 * they meet, a delete when it is empty): the styles after move with
 * their letters, and the new letters take the style of the one before.
 */
export function editText(
  photo: PhotoDocument,
  stepId: string,
  start: number,
  end: number,
  text: string,
): Edit<true> | null {
  const step = textStep(photo, stepId);
  if (!step) return null;
  const letters = lettersOf(step);
  const from = Math.max(0, Math.min(letters.length, Math.round(start)));
  const to = Math.max(from, Math.min(letters.length, Math.round(end)));
  const added = Array.from(text);
  const next = [...letters.slice(0, from), ...added, ...letters.slice(to)];
  const runs = spliceRuns(runsOf(step), from, to, added.length);
  return withValues(
    photo,
    step,
    { text: next.join(''), runs: normalizeRuns(runs) },
    'Edit text',
  );
}
