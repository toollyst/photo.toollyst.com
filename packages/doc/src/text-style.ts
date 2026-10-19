import {
  CHARACTER_KEYS,
  type CharacterStyle,
  normalizeRuns,
  PARAGRAPH_KEYS,
  type ParagraphStyle,
  type RunLinks,
  spliceRuns,
  styleRuns,
  type TextRun,
} from '@photo/engine';

import type {
  DocumentLibrary,
  NamedStyle,
  PhotoDocument,
  Step,
} from './document';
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

/** What a range's character settings and links are, and a paragraph's. */
const CHARACTER = new Set<string>([
  ...CHARACTER_KEYS,
  'characterStyle',
  'swatch',
]);
const PARAGRAPH = new Set<string>([...PARAGRAPH_KEYS, 'paragraphStyle']);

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
  style: StyleChange<
    CharacterStyle & Pick<RunLinks, 'characterStyle' | 'swatch'>
  >,
): Edit<true> | null {
  const step = textStep(photo, stepId);
  if (!step) return null;
  const length = lettersOf(step).length;
  const change: Record<string, unknown> = Object.fromEntries(
    Object.entries(style).filter(
      ([key, value]) => value !== undefined && CHARACTER.has(key),
    ),
  );
  // A color set by hand no longer follows a swatch.
  if ('color' in change && !('swatch' in change)) change.swatch = null;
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
  style: StyleChange<ParagraphStyle & Pick<RunLinks, 'paragraphStyle'>>,
): Edit<true> | null {
  const step = textStep(photo, stepId);
  if (!step) return null;
  const change = Object.fromEntries(
    Object.entries(style).filter(
      ([key, value]) => value !== undefined && PARAGRAPH.has(key),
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

/** A named style's kind: Photoshop's character styles or paragraph styles. */
export type TextStyleKind = 'character' | 'paragraph';

const LINK = {
  character: 'characterStyle',
  paragraph: 'paragraphStyle',
} as const;
const LIST = {
  character: 'characterStyles',
  paragraph: 'paragraphStyles',
} as const;

const stylesOf = (photo: PhotoDocument, kind: TextStyleKind) =>
  (photo.library?.[LIST[kind]] ?? []) as NamedStyle<Record<string, unknown>>[];

/** Only the settings of its kind, set to values. */
const settingsOf = (kind: TextStyleKind, style: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(style).filter(
      ([key, value]) =>
        value !== undefined &&
        value !== null &&
        (kind === 'character'
          ? (CHARACTER_KEYS as string[]).includes(key)
          : (PARAGRAPH_KEYS as string[]).includes(key)),
    ),
  );

/**
 * A named style made, or one redefined (by `id`): its letters (or
 * paragraphs) whose settings still are the style's change with it; those
 * set by hand since (overrides) stay. One undo; the style's id.
 */
export function defineTextStyle(
  photo: PhotoDocument,
  kind: TextStyleKind,
  given: {
    id?: string | null;
    name?: string | null;
    style: Record<string, unknown>;
  },
): Edit<string> | null {
  const styles = stylesOf(photo, kind);
  const style = settingsOf(kind, given.style);
  const old = given.id ? styles.find((each) => each.id === given.id) : null;
  if (given.id && !old) return null;
  const id = old?.id ?? crypto.randomUUID();
  const made = {
    id,
    name:
      given.name ||
      old?.name ||
      (kind === 'character' ? 'Character style' : 'Paragraph style'),
    style,
  };
  if (old && JSON.stringify(old) === JSON.stringify(made)) return null;
  const link = LINK[kind];
  const steps = old
    ? photo.steps.map((step) => {
        if (step.toolId !== TEXT_TOOL || !Array.isArray(step.values.runs)) {
          return step;
        }
        const runs = (step.values.runs as TextRun[]).map((run) => {
          if (run[link] !== id) return run;
          const next: Record<string, unknown> = { ...run };
          for (const key of new Set([
            ...Object.keys(old.style),
            ...Object.keys(style),
          ])) {
            // Set as the style had it: follows; set otherwise: an override.
            if (next[key] !== old.style[key]) continue;
            if (style[key] === undefined) delete next[key];
            else next[key] = style[key];
          }
          return next as TextRun;
        });
        return {
          ...step,
          values: { ...step.values, runs: normalizeRuns(runs) },
        };
      })
    : photo.steps;
  const library: DocumentLibrary = {
    ...photo.library,
    [LIST[kind]]: old
      ? styles.map((each) => (each.id === id ? made : each))
      : [...styles, made],
  };
  return {
    label: old ? `Redefine ${made.name}` : `New ${made.name}`,
    steps,
    selection: photo.selection,
    library,
    result: id,
  };
}

/** A named style taken away: its letters keep their settings, following nothing. */
export function removeTextStyle(
  photo: PhotoDocument,
  kind: TextStyleKind,
  id: string,
): Edit<true> | null {
  const styles = stylesOf(photo, kind);
  if (!styles.some((each) => each.id === id)) return null;
  const link = LINK[kind];
  const steps = photo.steps.map((step) => {
    if (step.toolId !== TEXT_TOOL || !Array.isArray(step.values.runs)) {
      return step;
    }
    const runs = (step.values.runs as TextRun[]).map((run) => {
      if (run[link] !== id) return run;
      const { [link]: _gone, ...rest } = run;
      return rest as TextRun;
    });
    return { ...step, values: { ...step.values, runs: normalizeRuns(runs) } };
  });
  return {
    label: 'Delete style',
    steps,
    selection: photo.selection,
    library: {
      ...photo.library,
      [LIST[kind]]: styles.filter((each) => each.id !== id),
    },
    result: true,
  };
}

/**
 * A named style on letters (character) or paragraphs (paragraph) of a
 * text, which then follow it. Settings set by hand there stay, unless
 * `clear` (Photoshop's Clear Override) puts the rest back to the layer's.
 */
export function applyTextStyle(
  photo: PhotoDocument,
  stepId: string,
  kind: TextStyleKind,
  id: string,
  at: { ranges?: { start: number; end: number }[]; paragraphs?: number[] },
  clear = false,
): Edit<true> | null {
  const named = stylesOf(photo, kind).find((each) => each.id === id);
  if (!named) return null;
  const keys = kind === 'character' ? CHARACTER_KEYS : PARAGRAPH_KEYS;
  const change: Record<string, unknown> = {
    ...(clear
      ? Object.fromEntries((keys as string[]).map((key) => [key, null]))
      : {}),
    ...named.style,
    [LINK[kind]]: id,
  };
  return kind === 'character'
    ? styleText(photo, stepId, at.ranges ?? [], change)
    : styleParagraphs(photo, stepId, at.paragraphs ?? [], change);
}
