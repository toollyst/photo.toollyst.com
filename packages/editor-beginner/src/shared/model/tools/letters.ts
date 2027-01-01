import {
  atItsSize,
  editStepProps,
  indentItem,
  listItemAt,
  makeList,
  type Step,
  type StyleChange,
  setLetterSize,
  styleLetters,
  styleParagraphs,
  typeText,
} from '@photo/doc';
import { layerFrame, type Photo, usePhotoStore } from '@photo/editor';
import {
  type CharacterStyle,
  ensureFont,
  type FormValues,
  type ListKind,
  type ListStyle,
  type ParagraphStyle,
  parseFontMix,
  styleAt,
  type TextRun,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { lettersAt, typedOver } from '../../lib/typed-units';
import {
  lettersHere,
  likeNext,
  pauseTyping,
  styledPicked,
  styleNext,
  type Typing,
  typingNow,
  wordsOf,
} from './typing';

/*
 * How letters of a text are set, and setting them: those picked while it is
 * typed in, what is typed next when none is, or all of the text when nobody
 * types in it.
 */

type Range = { start: number; end: number };

/** What a setting is where neither the layer nor its letters say. */
const PLAIN: Required<
  Pick<
    CharacterStyle,
    | 'scale'
    | 'underline'
    | 'strikethrough'
    | 'script'
    | 'baselineShift'
    | 'horizontalScale'
    | 'verticalScale'
    | 'italic'
    | 'uppercase'
    | 'letterSpacing'
    | 'variations'
    | 'mix'
  >
> = {
  scale: 100,
  underline: false,
  strikethrough: false,
  script: 'normal',
  baselineShift: 0,
  horizontalScale: 100,
  verticalScale: 100,
  italic: false,
  uppercase: false,
  letterSpacing: 0,
  variations: '',
  mix: '',
};

const runsOf = (step: Step): readonly TextRun[] =>
  Array.isArray(step.values.runs) ? (step.values.runs as TextRun[]) : [];

/**
 * The letters a style goes on: those picked; null for all of them, picked
 * or with the caret alone; an empty range for what is typed next, when a key
 * (`next`: ⌘B) sets that or has set it.
 */
export const pickedOf = (
  step: Step,
  typing: Typing | null,
  next = false,
): Range | null => {
  if (typing?.stepId !== step.id) return null;
  const { start, end } = typing;
  if (start === end) return typing.style || next ? { start, end } : null;
  // Every letter of it is the text itself: what is typed after is set so too.
  return start === 0 && end >= Array.from(wordsOf(step)).length
    ? null
    : { start, end };
};

export type Shown<T> = { value: T; mixed: boolean };

/** How the letters a style would go on are set now, and whether they are set in several ways. */
export function shownStyle<K extends keyof CharacterStyle>(
  step: Step,
  typing: Typing | null,
  key: K,
  next = false,
): Shown<NonNullable<CharacterStyle[K]>> {
  type Value = NonNullable<CharacterStyle[K]>;
  const tool = getTool(step.toolId);
  const own: FormValues = tool ? valuesOf(tool, step) : step.values;
  // On a line, a baseline shift is the letters' own.
  const layer = key === 'baselineShift' ? undefined : own[key];
  const base = (layer ?? PLAIN[key as keyof typeof PLAIN]) as Value;
  const runs = runsOf(step);
  const at = (index: number) =>
    (styleAt(runs, index)[key] ?? base) as unknown as Value;
  const picked = pickedOf(step, typing, next);
  if (picked && picked.start === picked.end) {
    const waits = typing?.style?.[key];
    return {
      value:
        waits === null
          ? base
          : ((waits as Value | undefined) ?? at(Math.max(0, picked.start - 1))),
      mixed: false,
    };
  }
  const { start, end } = picked ?? {
    start: 0,
    end: Array.from(wordsOf(step)).length,
  };
  if (end <= start) return { value: base, mixed: false };
  const value = at(start);
  // Only where one range ends and another starts may it change.
  const edges = runs
    .flatMap((run) => [run.start, run.end])
    .filter((edge) => edge > start && edge < end);
  return { value, mixed: edges.some((edge) => at(edge) !== value) };
}

/** The font asked for last: one that comes late, after another was, isn't put on. */
let asked = 0;

/**
 * Letters set in another font or weight, once this device has it for them:
 * measured in what stands in for it, they would come out another size.
 */
export async function putFont(
  photoId: string,
  stepId: string,
  style: StyleChange<
    Pick<CharacterStyle, 'font' | 'weight' | 'italic' | 'variations' | 'mix'>
  >,
  next = false,
  /** One after another is one Undo, as fonts are tried by the keys. */
  tried = true,
) {
  const mine = ++asked;
  const step = usePhotoStore
    .getState()
    .photos[photoId]?.steps.find(({ id }) => id === stepId);
  if (!step) return;
  const typing = typingNow();
  const now = <K extends 'font' | 'weight' | 'italic'>(key: K) =>
    style[key] ?? shownStyle(step, typing, key, next).value;
  await Promise.all([
    ensureFont(now('font'), now('weight'), wordsOf(step), now('italic')),
    ...Object.values(parseFontMix(style.mix)).map(({ font, weight }) =>
      ensureFont(font, weight ?? now('weight'), wordsOf(step), now('italic')),
    ),
  ]);
  if (mine === asked) putStyle(photoId, stepId, style, tried, next);
}

/** Sets letters: those picked, the next ones typed, or all of the text. */
export function putStyle(
  photoId: string,
  stepId: string,
  style: StyleChange<CharacterStyle>,
  /** What a hand is dragging: all of the drag is one Undo. */
  dragged = false,
  /** With the caret alone, it is for what is typed next. */
  next = false,
) {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = photo?.steps.find(({ id }) => id === stepId);
  if (!photo || !step) return;
  const typing = typingNow();
  const picked = pickedOf(step, typing, next);
  if (picked && picked.start === picked.end) {
    styleNext(style);
    return;
  }
  const frame = layerFrame(photo);
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = styleLetters(
      now,
      stepId,
      picked ? [picked] : null,
      style,
      frame,
    );
    const of = picked ? `${picked.start}-${picked.end}` : 'all';
    return (
      edit && {
        ...edit,
        live: true,
        ...(dragged
          ? { key: `letters:${stepId}:${of}:${Object.keys(style).join()}` }
          : {}),
      }
    );
  });
  if (typing && typing.start < typing.end) styledPicked();
  if (!picked) nextLike(photoId, stepId);
}

/** The next text put on the photo is set as this one is now. */
function nextLike(photoId: string, stepId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = photo?.steps.find(({ id }) => id === stepId);
  if (photo && step) likeNext(photo, step);
}

/** How big the letters are, in pixels of the photo: the layer's, before what a range makes of it. */
export const layerPx = (photo: Photo, step: Step) =>
  lettersHere(photo, step, layerFrame(photo))?.px ?? null;

/**
 * How big the letters a style would go on are. Those of all of the text, set
 * in several sizes, are as big as the text itself is: the rest goes by it.
 */
export function shownSize(photo: Photo, step: Step, typing: Typing | null) {
  const scale = shownStyle(step, typing, 'scale');
  const whole = !pickedOf(step, typing);
  const share = whole && scale.mixed ? 100 : Number(scale.value);
  return { px: ((layerPx(photo, step) ?? 0) * share) / 100, share };
}

/** Letters so many pixels of the photo big. */
export function putSize(photoId: string, stepId: string, px: number) {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = photo?.steps.find(({ id }) => id === stepId);
  const own = photo && step && layerPx(photo, step);
  if (!photo || !step || !own) return;
  if (pickedOf(step, typingNow())) {
    putStyle(photoId, stepId, { scale: (100 * px) / own }, true);
    return;
  }
  const frame = layerFrame(photo);
  const { share } = shownSize(photo, step, null);
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = setLetterSize(now, stepId, (100 * px) / share, frame);
    return edit && { ...edit, key: `letters:${stepId}:size`, live: true };
  });
  nextLike(photoId, stepId);
}

/** Sets the text itself, its letters as big as they were. */
export function putLayer(
  photoId: string,
  stepId: string,
  values: FormValues,
  /** What a hand is dragging: all of the drag is one Undo. */
  dragged = false,
) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return;
  const frame = layerFrame(photo);
  const keys = Object.keys(values);
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = atItsSize(
      now,
      stepId,
      editStepProps(
        now,
        stepId,
        keys.map((key) => [`layer.${key}`, values[key]]),
      ),
      frame,
    );
    return (
      edit && {
        ...edit,
        label: 'Character settings',
        key: dragged ? `letters:${stepId}:${keys.join()}` : undefined,
      }
    );
  });
  nextLike(photoId, stepId);
}

/** The words of a text as a field beside the photo has them: its letters keep their styles, and are as big as they were. */
export function putWords(photoId: string, stepId: string, words: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = photo?.steps.find(({ id }) => id === stepId);
  if (!photo || !step) return;
  const was = wordsOf(step);
  const { start, end, text } = typedOver(was, words, words.length);
  const frame = layerFrame(photo);
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = typeText(
      now,
      stepId,
      { start: lettersAt(was, start), end: lettersAt(was, end) },
      text,
      frame,
    );
    return edit && { ...edit, key: `words:${stepId}`, live: true };
  });
}

/** The paragraphs a setting goes on, by number: those the letters picked are in; null for all. */
function paragraphsOf(step: Step, typing: Typing | null): number[] | null {
  const picked = pickedOf(step, typing);
  if (!picked) return null;
  const letters = Array.from(wordsOf(step));
  const until = (index: number) =>
    letters.slice(0, index).filter((letter) => letter === '\n').length;
  const first = until(picked.start);
  const last = until(Math.max(picked.start, picked.end - 1));
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

type ParagraphKey =
  | 'align'
  | 'breaks'
  | 'wideMarks'
  | 'latinGap'
  | 'direction'
  | 'kashida'
  | keyof ListStyle;
type ParagraphValue<K extends ParagraphKey> = NonNullable<ParagraphStyle[K]>;
/** What a paragraph setting is where neither the layer nor its letters say. */
const PLAIN_PARAGRAPH: { [K in ParagraphKey]: ParagraphValue<K> } = {
  align: 'auto',
  breaks: 'words',
  wideMarks: 'full',
  latinGap: 0,
  direction: 'auto',
  kashida: true,
  list: 'none',
  listMark: '',
  listLevel: 0,
  listFrom: 1,
};

/** How the paragraphs a hand is in are set. */
export function shownParagraph<K extends ParagraphKey>(
  step: Step,
  typing: Typing | null,
  key: K,
): Shown<ParagraphValue<K>> {
  const base =
    (step.values[key] as ParagraphValue<K> | undefined) ?? PLAIN_PARAGRAPH[key];
  const runs = runsOf(step);
  const letters = Array.from(wordsOf(step));
  const starts = [0];
  letters.forEach((letter, index) => {
    if (letter === '\n') starts.push(index + 1);
  });
  const chosen = paragraphsOf(step, typing) ?? starts.map((_, i) => i);
  const all = chosen.map(
    (i) =>
      (styleAt(runs, starts[i] ?? 0)[key] as ParagraphValue<K> | undefined) ??
      base,
  );
  return {
    value: all[0] ?? base,
    mixed: all.some((each) => each !== all[0]),
  };
}

/** Sets the paragraphs a hand is in; `dragged` when it goes on changing. */
export function putParagraph<K extends ParagraphKey>(
  photoId: string,
  stepId: string,
  key: K,
  value: ParagraphValue<K>,
  dragged = false,
) {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = photo?.steps.find(({ id }) => id === stepId);
  if (!step) return;
  const chosen = paragraphsOf(step, typingNow());
  const { edit } = usePhotoStore.getState();
  const held = dragged ? { key: `paragraph:${stepId}:${key}`, live: true } : {};
  // A paragraph with no letter yet can't hold a setting: the text's own then.
  const letters = Array.from(wordsOf(step)).length;
  if (chosen && letters) {
    edit(photoId, (now) => {
      const made = styleParagraphs(now, stepId, chosen, { [key]: value });
      return made && { ...made, ...held };
    });
    return;
  }
  edit(photoId, (now) => {
    const own = styleParagraphs(now, stepId, [], { [key]: null });
    const doc = own ? { ...now, steps: own.steps } : now;
    return {
      label: 'Paragraph settings',
      steps: doc.steps.map((each) =>
        each.id === stepId
          ? { ...each, values: { ...each.values, [key]: value } }
          : each,
      ),
      selection: now.selection,
      result: true,
      ...held,
    };
  });
}

/** Makes the paragraphs a hand is in a list, or no longer one. */
export function putList(
  photoId: string,
  stepId: string,
  kind: ListKind,
  mark?: string,
) {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = photo?.steps.find(({ id }) => id === stepId);
  if (!photo || !step) return;
  const chosen = paragraphsOf(step, typingNow()) ?? [];
  const frame = layerFrame(photo);
  pauseTyping();
  usePhotoStore
    .getState()
    .edit(photoId, (now) => makeList(now, stepId, chosen, kind, frame, mark));
}

/** The item of a list the caret is in; null when it is in none, or letters are picked. */
export function itemHere(typing: Typing) {
  const photo = usePhotoStore.getState().photos[typing.photoId];
  const step = photo?.steps.find(({ id }) => id === typing.stepId);
  return step ? listItemAt(step, typing.start) : null;
}

/** The list's item the caret is in goes further in, or out; out of the list from its first level. */
export function moveItem(typing: Typing, by: number) {
  const { photoId, stepId, start } = typing;
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return;
  const frame = layerFrame(photo);
  pauseTyping();
  usePhotoStore
    .getState()
    .edit(photoId, (now) => indentItem(now, stepId, start, by, frame));
}

const BOLD = 600;
export const isBold = (step: Step, typing: Typing | null, next = false) => {
  const { value, mixed } = shownStyle(step, typing, 'weight', next);
  return Number(value) >= BOLD && !mixed;
};

const stepIn = ({ photoId, stepId }: Typing) =>
  usePhotoStore
    .getState()
    .photos[photoId]?.steps.find(({ id }) => id === stepId);

/** Bold, italic or underlined, or no more of it once all that is picked is. */
export function toggleStyle(
  typing: Typing,
  what: 'bold' | 'italic' | 'underline',
) {
  const step = stepIn(typing);
  if (!step) return;
  if (what === 'bold') {
    const weight = isBold(step, typing, true) ? 400 : 700;
    void putFont(typing.photoId, typing.stepId, { weight }, true);
    return;
  }
  const { value, mixed } = shownStyle(step, typing, what, true);
  const to = { [what]: !(value === true && !mixed) };
  putStyle(typing.photoId, typing.stepId, to, false, true);
}

/** What is picked a tenth bigger, or as much smaller. */
export function growLetters(typing: Typing, way: 1 | -1) {
  const step = stepIn(typing);
  if (!step) return;
  const { value } = shownStyle(step, typing, 'scale', true);
  const scale =
    Math.round(Number(value) * (way > 0 ? 1.1 : 1 / 1.1) * 100) / 100;
  putStyle(typing.photoId, typing.stepId, { scale }, true, true);
}
