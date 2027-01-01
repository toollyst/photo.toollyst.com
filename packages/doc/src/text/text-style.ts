import {
  boxKeepingSize,
  CHARACTER_KEYS,
  type CharacterStyle,
  getLayerSpec,
  normalizeRuns,
  PARAGRAPH_KEYS,
  type ParagraphStyle,
  parseTabStops,
  type RunLinks,
  type Size,
  spliceRuns,
  styleRuns,
  type TabStop,
  type TextRun,
  tabStopsText,
  textLetters,
} from '@photo/engine';

import type {
  DocumentLibrary,
  NamedStyle,
  PhotoDocument,
  Step,
} from '../document';
import type { Edit } from '../edit';
import { editStepProps } from '../edits';
import { stepLayers } from '../step-layers';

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
export const runsOf = (step: Step): TextRun[] =>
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

/**
 * Illustrator's Touch Type on one letter: moved along the line and up
 * (`move`, % of its size; the letters after it stay), scaled (`scale`, %
 * of its size now) and turned (`rotate`, degrees counterclockwise), each
 * added to what the letter has. Null when the step is not text, there is
 * no such letter, or nothing changes.
 */
export function touchType(
  photo: PhotoDocument,
  stepId: string,
  letter: number,
  touch: { move?: { x: number; y: number }; scale?: number; rotate?: number },
): Edit<true> | null {
  const step = textStep(photo, stepId);
  if (!step || letter < 0 || letter >= lettersOf(step).length) return null;
  const own: CharacterStyle =
    runsOf(step).find((run) => run.start <= letter && letter < run.end) ?? {};
  const style: StyleChange<CharacterStyle> = {};
  type Touched = 'nudge' | 'baselineShift' | 'scale' | 'rotation';
  // Back at the layer's value, the setting comes off the letter.
  const put = (key: Touched, base: number, value: number) => {
    if (value !== (own[key] ?? base))
      style[key] = value === base ? null : value;
  };
  if (touch.move) {
    put('nudge', 0, (own.nudge ?? 0) + touch.move.x);
    put('baselineShift', 0, (own.baselineShift ?? 0) + touch.move.y);
  }
  if (touch.scale !== undefined) {
    put('scale', 100, ((own.scale ?? 100) * touch.scale) / 100);
  }
  if (touch.rotate !== undefined) {
    // Within a half turn either way, as Illustrator shows it.
    const turned = (own.rotation ?? 0) + touch.rotate;
    put('rotation', 0, ((((turned + 180) % 360) + 360) % 360) - 180);
  }
  const edit = styleText(
    photo,
    stepId,
    [{ start: letter, end: letter + 1 }],
    style,
  );
  return edit && { ...edit, label: 'Touch Type' };
}

/** The letter ranges of a text's paragraphs, each with the line break after it. */
export function paragraphRanges(
  letters: string[],
): { start: number; end: number }[] {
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
 * Illustrator's Tabs panel: the tab stops of a text layer, or of some of
 * its paragraphs (by number, from 0); none takes them off (paragraphs
 * then go by the layer's).
 */
export function setTabStops(
  photo: PhotoDocument,
  stepId: string,
  stops: TabStop[],
  paragraphs?: number[],
): Edit<true> | null {
  const step = textStep(photo, stepId);
  if (!step) return null;
  // In order along the line, one to a place, as the layout reads them.
  const text = tabStopsText(parseTabStops(tabStopsText(stops)));
  if (paragraphs?.length) {
    const made = styleParagraphs(photo, stepId, paragraphs, {
      tabStops: text || null,
    });
    return made && { ...made, label: 'Tab stops' };
  }
  if (text === String(step.values.tabStops ?? '')) return null;
  const made = editStepProps(photo, stepId, [['layer.tabStops', text]]);
  return made && { ...made, label: 'Tab stops', result: true };
}

/** Letters [start, end) of a text become `text`. */
export type LettersChange = { start: number; end: number; text: string };

/**
 * Letters of a text step replaced, in any number of places that don't
 * overlap: the styles after move with their letters, and the new letters
 * take the style of the one before.
 */
export function editTextAt(
  photo: PhotoDocument,
  stepId: string,
  changes: readonly LettersChange[],
): Edit<true> | null {
  const step = textStep(photo, stepId);
  if (!step) return null;
  const letters = lettersOf(step);
  const kept: string[] = [];
  let runs = runsOf(step);
  let last = letters.length;
  // From the end, so the places before stay where they are.
  for (const { start, end, text } of [...changes].sort(
    (a, b) => b.start - a.start,
  )) {
    const from = Math.max(0, Math.min(last, Math.round(start)));
    const to = Math.max(from, Math.min(last, Math.round(end)));
    kept.push(letters.slice(to, last).join(''), text);
    if (runs.length) runs = spliceRuns(runs, from, to, Array.from(text).length);
    last = from;
  }
  kept.push(letters.slice(0, last).join(''));
  return withValues(
    photo,
    step,
    { text: kept.reverse().join(''), runs: normalizeRuns(runs) },
    'Edit text',
  );
}

/** One place of a text replaced by `text` (an insert when it is empty, a delete when `text` is). */
export const editText = (
  photo: PhotoDocument,
  stepId: string,
  start: number,
  end: number,
  text: string,
): Edit<true> | null => editTextAt(photo, stepId, [{ start, end, text }]);

/**
 * An edit of a text with its letters left as big as they are in a frame of
 * `frame` pixels: a text that fills its box would shrink as it grows
 * longer, so its box goes with it instead. As it is for any other step.
 */
export function atItsSize<R>(
  photo: PhotoDocument,
  stepId: string,
  edit: Edit<R> | null,
  frame: Size,
  px?: number,
): Edit<R> | null {
  const before = textStep(photo, stepId);
  const after = edit?.steps.find((step) => step.id === stepId);
  if (!before || !edit || !after || after === before) return edit;
  const propsOf = (step: Step) => stepLayers(step)?.[0]?.props;
  const [was, now] = [propsOf(before), propsOf(after)];
  const placement = was && now && boxKeepingSize(was, now, frame, px);
  if (!placement) return edit;
  return {
    ...edit,
    steps: edit.steps.map((step) =>
      step === after
        ? { ...step, values: { ...step.values, placement } }
        : step,
    ),
  };
}

/** `atItsSize` for each text an edit changed; as it is when nobody says how big the photo is. */
export function atTheirSizes<R>(
  photo: PhotoDocument,
  edit: Edit<R> | null,
  frame: Size | undefined,
): Edit<R> | null {
  if (!edit || !frame) return edit;
  let made: Edit<R> | null = edit;
  photo.steps.forEach((step, index) => {
    if (step.toolId === TEXT_TOOL && edit.steps[index] !== step) {
      made = atItsSize(photo, step.id, made, frame);
    }
  });
  return made;
}

/** The character settings the layer itself has a value for; the rest are only on ranges. */
const OF_LAYER = new Set<string>([
  'font',
  'mix',
  'weight',
  'italic',
  'color',
  'letterSpacing',
  'uppercase',
  'smallCaps',
  'ligatures',
  'figures',
  'alternates',
  'variations',
]);

/**
 * Character settings on `ranges` of a text, its other letters as big as
 * they were; on all of it when null: the layer's own values then, and no
 * range says otherwise any more. One Undo.
 */
export function styleLetters(
  photo: PhotoDocument,
  stepId: string,
  ranges: { start: number; end: number }[] | null,
  style: StyleChange<CharacterStyle>,
  frame: Size,
): Edit<true> | null {
  if (ranges) {
    return atItsSize(
      photo,
      stepId,
      styleText(photo, stepId, ranges, style),
      frame,
    );
  }
  const step = textStep(photo, stepId);
  if (!step) return null;
  const plain = getLayerSpec('text')?.props;
  const now = stepLayers(step)?.[0]?.props;
  const own = Object.entries(style)
    .filter(([key, value]) => OF_LAYER.has(key) && value !== undefined)
    // Taken away, it is what a new text has.
    .map(([key, value]) => [key, value ?? plain?.[key]?.default] as const)
    .filter(([key, value]) => now?.[key] !== value);
  const values = own.length
    ? editStepProps(
        photo,
        stepId,
        own.map(([key, value]): [string, unknown] => [`layer.${key}`, value]),
      )
    : null;
  const after = values ? { ...photo, steps: values.steps } : photo;
  const runs = styleText(
    after,
    stepId,
    [],
    Object.fromEntries(
      Object.entries(style).map(([key, value]) => [
        key,
        OF_LAYER.has(key) ? null : value,
      ]),
    ),
  );
  const steps = runs?.steps ?? values?.steps;
  return steps
    ? atItsSize(
        photo,
        stepId,
        {
          label: 'Character settings',
          steps,
          selection: photo.selection,
          result: true,
        },
        frame,
      )
    : null;
}

/** A text's letters `px` pixels big in a frame of `frame`: its box grows or shrinks with them. */
export function setLetterSize(
  photo: PhotoDocument,
  stepId: string,
  px: number,
  frame: Size,
): Edit<true> | null {
  const step = textStep(photo, stepId);
  if (!step || !(px > 0)) return null;
  const size = (100 * px) / Math.min(frame.width, frame.height);
  // Kept by the text that fills its box too: wrapped, or in a corner, it is that big.
  const sized = editStepProps(photo, stepId, [['layer.size', size]]);
  const edit = atItsSize(
    photo,
    stepId,
    {
      label: 'Text size',
      // Another step object, though its size was that already: its box may not be.
      steps:
        sized?.steps ??
        photo.steps.map((each) => (each === step ? { ...each } : each)),
      selection: photo.selection,
      result: true as const,
    },
    frame,
    px,
  );
  const after = edit?.steps.find(({ id }) => id === stepId);
  return edit && JSON.stringify(after?.values) !== JSON.stringify(step.values)
    ? edit
    : null;
}

/** What is typed in a text: letters [start, end) become `text`, in `style` when one waits for them. */
export function typeText(
  photo: PhotoDocument,
  stepId: string,
  at: { start: number; end: number },
  text: string,
  frame: Size,
  style?: StyleChange<CharacterStyle> | null,
): Edit<true> | null {
  const typed = editText(photo, stepId, at.start, at.end, text);
  const count = Array.from(text).length;
  const styled =
    typed && style && count
      ? styleText(
          { ...photo, steps: typed.steps },
          stepId,
          [{ start: at.start, end: at.start + count }],
          style,
        )
      : null;
  return atItsSize(
    photo,
    stepId,
    typed && { ...typed, steps: styled?.steps ?? typed.steps },
    frame,
  );
}

/** A named style's kind: Photoshop's character styles or paragraph styles. */
export type TextStyleKind = 'character' | 'paragraph';

export const LINK = {
  character: 'characterStyle',
  paragraph: 'paragraphStyle',
} as const;
const LIST = {
  character: 'characterStyles',
  paragraph: 'paragraphStyles',
} as const;

export const stylesOf = (photo: PhotoDocument, kind: TextStyleKind) =>
  (photo.library?.[LIST[kind]] ?? []) as NamedStyle<Record<string, unknown>>[];

/**
 * What a style of each kind sets: a character style its letters'; a
 * paragraph style its paragraphs' and, as Photoshop's (Basic Character
 * Formats), its letters' too.
 */
const KEYS: Record<TextStyleKind, string[]> = {
  character: CHARACTER_KEYS as string[],
  paragraph: [...PARAGRAPH_KEYS, ...CHARACTER_KEYS] as string[],
};

/**
 * How big a text's letters are before a range says otherwise, % of the
 * photo's shorter side: a style's own size (`size`, as Photoshop's points) is
 * the same on every text, whatever each one's letters are. Where nobody
 * measures it is what the layer says, which a text that fills its box doesn't
 * go by.
 */
export type TextSizes = (step: Step) => number;
export const sizeSaid: TextSizes = (step) =>
  Number(stepLayers(step)?.[0]?.props.size) || 100;

/** `TextSizes` measured in a photo of these pixels; as the layer says where letters can't be measured. */
export const sizesIn =
  (frame: Size): TextSizes =>
  (step) => {
    const props = stepLayers(step)?.[0]?.props;
    const px = props && textLetters(props, frame)?.px;
    return px
      ? (100 * px) / Math.min(frame.width, frame.height)
      : sizeSaid(step);
  };

/** A style's settings as they are set on letters of a text so big: its size as a share of theirs. */
export function styleOnText(
  style: Record<string, unknown>,
  own: number,
): Record<string, unknown> {
  const { size, ...rest } = style;
  if (typeof size !== 'number' || !(size > 0) || !(own > 0)) return rest;
  return { ...rest, scale: Math.round((10_000 * size) / own) / 100 };
}

/** Whether a setting is as a style has it: a size within what is kept of one. */
export const asStyled = (key: string, now: unknown, styled: unknown) =>
  key === 'scale' && typeof now === 'number' && typeof styled === 'number'
    ? Math.abs(now - styled) <= 0.011 + styled * 1e-4
    : now === styled;

/** Only the settings of its kind, set to values; a size of its own instead of a share of each text's. */
const settingsOf = (kind: TextStyleKind, style: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(style).filter(
      ([key, value]) =>
        value !== undefined &&
        value !== null &&
        (key === 'size'
          ? Number(value) > 0
          : KEYS[kind].includes(key) &&
            !(key === 'scale' && Number(style.size) > 0)),
    ),
  );

/**
 * The letter settings a run keeps over its paragraph's style: those its
 * character style sets (a character style wins, as in Photoshop).
 */
export function ownedBy(photo: PhotoDocument, run: TextRun): Set<string> {
  const style = run.characterStyle
    ? stylesOf(photo, 'character').find(
        (each) => each.id === run.characterStyle,
      )
    : undefined;
  return new Set(style ? Object.keys(style.style) : []);
}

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
  { sizes = sizeSaid, frame }: { sizes?: TextSizes; frame?: Size } = {},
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
    ...(old?.from ? { from: old.from } : {}),
  };
  if (old && JSON.stringify(old) === JSON.stringify(made)) return null;
  const link = LINK[kind];
  const steps = old
    ? photo.steps.map((step) => {
        if (step.toolId !== TEXT_TOOL || !Array.isArray(step.values.runs)) {
          return step;
        }
        const own = sizes(step);
        const [was, now] = [old.style, style].map((each) =>
          styleOnText(each, own),
        );
        const runs = (step.values.runs as TextRun[]).map((run) => {
          if (run[link] !== id) return run;
          const next: Record<string, unknown> = { ...run };
          const owned = kind === 'paragraph' ? ownedBy(photo, run) : new Set();
          for (const key of new Set([
            ...Object.keys(was),
            ...Object.keys(now),
          ])) {
            // Set as the style had it: follows; set otherwise: an override.
            if (!asStyled(key, next[key], was[key]) || owned.has(key)) continue;
            if (now[key] === undefined) delete next[key];
            else next[key] = now[key];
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
  return atTheirSizes(
    photo,
    {
      label: old ? `Redefine ${made.name}` : `New ${made.name}`,
      overLocks: true,
      steps,
      selection: photo.selection,
      library,
      result: id,
    },
    frame,
  );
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
  { sizes = sizeSaid, frame }: { sizes?: TextSizes; frame?: Size } = {},
): Edit<true> | null {
  const named = stylesOf(photo, kind).find((each) => each.id === id);
  const step = textStep(photo, stepId);
  if (!named || !step) return null;
  const change: Record<string, unknown> = {
    ...(clear ? Object.fromEntries(KEYS[kind].map((key) => [key, null])) : {}),
    ...styleOnText(named.style, sizes(step)),
    [LINK[kind]]: id,
  };
  if (kind === 'character') {
    return atTheirSizes(
      photo,
      styleText(photo, stepId, at.ranges ?? [], change),
      frame,
    );
  }
  const all = paragraphRanges(lettersOf(step));
  const chosen = at.paragraphs?.length
    ? [...new Set(at.paragraphs)].flatMap((index) => all[index] ?? [])
    : all;
  let runs = runsOf(step);
  for (const { start, end } of chosen) {
    if (end <= start) continue;
    // Each letter of the paragraph linked to it, so each is in a run…
    runs = styleRuns(runs, start, end, { [LINK[kind]]: id });
    // …then its settings on each run's part, but for what a character
    // style there sets.
    const parts = runs
      .filter((run) => run.end > start && run.start < end)
      .map((run) => ({
        start: Math.max(start, run.start),
        end: Math.min(end, run.end),
        owned: ownedBy(photo, run),
      }));
    for (const part of parts) {
      const own: Record<string, unknown> = Object.fromEntries(
        Object.entries(change).filter(([key]) => !part.owned.has(key)),
      );
      // A color the style sets no longer follows a swatch.
      if (own.color != null) own.swatch = null;
      runs = styleRuns(runs, part.start, part.end, own);
    }
  }
  return atTheirSizes(
    photo,
    withValues(
      photo,
      step,
      { runs: normalizeRuns(runs) },
      'Paragraph settings',
    ),
    frame,
  );
}
