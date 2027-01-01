import {
  addLayer,
  editStepProps,
  isStepLocked,
  isStepOn,
  type PhotoDocument,
  removeStep,
  type Step,
  type StyleChange,
  showsThrough,
  stepLayers,
  typeText,
  withWraps,
} from '@photo/doc';
import {
  layerFrame,
  type Photo,
  putDown,
  takeTool,
  usePhotoStore,
} from '@photo/editor';
import {
  type CharacterStyle,
  type FormValues,
  fontEpoch,
  getLayerSpec,
  onFonts,
  type Size,
  type TextLetters,
  textLetters,
} from '@photo/engine';
import { useMemo, useSyncExternalStore } from 'react';
import { create } from 'zustand';

import { lookAt } from '../stage/looking';

/*
 * A text typed in on the photo: which, and what of it is picked. Every
 * letter is an edit of the photo the moment it is typed, one still being
 * composed too, so what shows is the text as it is drawn. Letters are
 * counted as the document counts them (code points).
 */

export const TEXT_TOOL = 'layer:text';
/** The tool in hand while a text is typed in, and that puts a new one. */
export const TYPE = 'text';

/** What is picked: letters [start, end), or the place between two when they meet. */
export type PickedLetters = {
  start: number;
  end: number;
  /** The caret is at the start of them. */
  back: boolean;
  /** At a line's own break, the caret is at the end of the line before it. */
  before: boolean;
  /** How far along its line the caret was before it went up or down. */
  goal: number | null;
};

export type Typing = PickedLetters & {
  photoId: string;
  stepId: string;
  /** What the next letter typed is set in. */
  style: StyleChange<CharacterStyle> | null;
  /** What is picked was just set in something: that is what is to be seen, not what is picked. */
  styled: boolean;
  /** Put there to be typed in: with nothing typed, it goes again. */
  made: boolean;
  /** Nothing was typed since: what is first is one Undo with the text itself. */
  fresh: boolean;
  /** Letters being composed by an input method. */
  composing: { start: number; end: number } | null;
  /** The Undo what is typed goes into. */
  key: string;
};

const useState = create<{ now: Typing | null }>(() => ({ now: null }));

/** The text typed in on a photo, while rendering. */
export const useTyping = (photoId: string): Typing | null =>
  useState(({ now }) => (now?.photoId === photoId ? now : null));

export const typingNow = () => useState.getState().now;

/** What a pause this long ends: what is typed after it is another Undo. */
const PAUSE_MS = 1200;
let last = { at: 0, taken: false };

const change = (how: Partial<Typing>) =>
  useState.setState(({ now }) => ({ now: now && { ...now, ...how } }));

export const newKey = () => `typing:${crypto.randomUUID()}`;

/** What comes next is another Undo than what was typed. */
export const pauseTyping = () => change(anotherUndo());
const anotherUndo = (): Partial<Typing> =>
  useState.getState().now?.fresh ? {} : { key: newKey() };

const stepOf = (photo: PhotoDocument | undefined, stepId: string) =>
  photo?.steps.find((step) => step.id === stepId);

export const wordsOf = (step: Step | undefined) =>
  String(step?.values.text ?? '');

/** What the text typed in says now. */
export function typedText() {
  const { now } = useState.getState();
  return now
    ? wordsOf(stepOf(usePhotoStore.getState().photos[now.photoId], now.stepId))
    : '';
}

/** The field a text is typed in through is given the keyboard again. */
export const TYPING_FIELD = 'data-typing-field';
export const focusTyping = () =>
  requestAnimationFrame(() =>
    document
      .querySelector<HTMLElement>(`[${TYPING_FIELD}]`)
      ?.focus({ preventScroll: true }),
  );

/** Whether a text can be typed in where it shows: seen, not locked, not tiled, and not on a layer that is moved whole. */
export const canType = (photo: Photo, step: Step) =>
  step.toolId === TEXT_TOOL &&
  isStepOn(photo, step) &&
  !isStepLocked(photo, step) &&
  !showsThrough(photo, step) &&
  step.values.repeat !== true;

/** A text's values as it is drawn: every one, and what it runs round. */
export const drawnProps = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  step: Step,
) => withWraps(photo, step, stepLayers(step) ?? [])[0]?.props;

type Known = {
  letters: TextLetters | null;
  frame: Size;
  fonts: number;
  round: string;
};
const known = new WeakMap<object, Known>();

/** Where a text's letters are in a frame of these pixels. */
export function lettersHere(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  step: Step,
  frame: Size,
): TextLetters | null {
  const props = drawnProps(photo, step);
  if (!props) return null;
  const fonts = fontEpoch();
  const round = JSON.stringify(props.wrapAround ?? null);
  const found = known.get(step.values);
  if (
    found?.fonts === fonts &&
    found.round === round &&
    found.frame.width === frame.width &&
    found.frame.height === frame.height
  ) {
    return found.letters;
  }
  const letters = textLetters(props, frame);
  known.set(step.values, { letters, frame, fonts, round });
  return letters;
}

/** `lettersHere` while rendering, again when a font came. */
export function useLetters(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  step: Step | null | undefined,
  frame: Size,
): TextLetters | null {
  const fonts = useSyncExternalStore(onFonts, fontEpoch, fontEpoch);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a font that came measures otherwise
  return useMemo(
    () => (step ? lettersHere(photo, step, frame) : null),
    [photo.steps, photo.groups, step, frame, fonts],
  );
}

const NOWHERE = { back: false, before: false, goal: null } as const;

/** Types in a text there is, its tool in hand; all of it picked when nothing else is said. */
export function startTyping(
  photoId: string,
  stepId: string,
  picked?: Partial<PickedLetters>,
  made: string | null = null,
) {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = stepOf(photo, stepId);
  if (!photo || !step || !canType(photo, step)) return false;
  const { now } = useState.getState();
  if (now && (now.stepId !== stepId || now.photoId !== photoId)) leaveText();
  const { selection } = photo;
  if (selection.kind !== 'step' || selection.stepId !== stepId) {
    usePhotoStore.getState().select(photoId, { kind: 'step', stepId });
  }
  lookAt(photoId, { kind: 'step' });
  last = { at: performance.now(), taken: false };
  useState.setState({
    now: {
      photoId,
      stepId,
      start: 0,
      end: Array.from(wordsOf(step)).length,
      ...NOWHERE,
      ...picked,
      style: null,
      styled: false,
      made: made !== null,
      fresh: made !== null,
      composing: null,
      key: made ?? newKey(),
    },
  });
  // In hand once it is typed in: taken by itself, it puts one there.
  takeTool(photoId, TYPE);
  return true;
}

/** How the last text a hand styled is set: the next is set so. */
const LOOK = [
  'font',
  'mix',
  'weight',
  'italic',
  'color',
  'variations',
  'letterSpacing',
  'lineHeight',
  'orientation',
] as const;
let look: FormValues = {};
/** Texts whose color nobody chose, and what was put on for where they are. */
const inks = new Map<string, string>();
/** How big its letters were, a share of the photo's shorter side. */
let lookSize: number | null = null;
export const nextSize = () => lookSize;

/** The next text is set as this one is. */
export function likeNext(photo: Photo, step: Step) {
  const frame = layerFrame(photo);
  const px = lettersHere(photo, step, frame)?.px;
  if (px) lookSize = px / Math.min(frame.width, frame.height);
  look = Object.fromEntries(
    LOOK.flatMap((key) =>
      step.values[key] === undefined ||
      // The next text is somewhere else: its own is found there.
      (key === 'color' && inks.get(step.id) === step.values.color)
        ? []
        : [[key, step.values[key]]],
    ),
  );
}

/** The color of a text just put there, in the same Undo, unless someone set one. */
export function inkText(color: string) {
  const { now } = useState.getState();
  if (!now) return;
  const step = stepOf(usePhotoStore.getState().photos[now.photoId], now.stepId);
  const plain = getLayerSpec('text')?.props.color.default;
  const own = step?.values.color ?? plain;
  if (!step || (own !== plain && own !== color)) return;
  inks.set(step.id, color);
  if (own === color) return;
  usePhotoStore.getState().edit(now.photoId, (doc) => {
    const edit = editStepProps(doc, now.stepId, [['layer.color', color]]);
    return edit && { ...edit, key: now.key, mergeAnyTime: true, live: true };
  });
}

/**
 * Puts a new text on a layer of its own and types in it: nothing in it yet,
 * unless `values` say so, and then all of it picked.
 */
export function putText(photoId: string, values: FormValues): boolean {
  const key = newKey();
  const id = usePhotoStore.getState().edit(photoId, (now, others) => {
    const edit = addLayer(
      // Not onto the layer selected: each text is a layer people can move.
      { ...now, selection: { kind: 'output' } },
      {
        toolId: TEXT_TOOL,
        name: 'Text',
        values: { ...look, position: 'free', text: '', ...values },
      },
      others,
    );
    return edit && { ...edit, key, live: true };
  });
  if (!id) return false;
  // Put there as a drag ends, it is in the drag's Undo, and so is what is typed.
  const made = usePhotoStore.getState().undoStack[photoId]?.at(-1)?.key;
  return startTyping(photoId, id, undefined, made ?? key);
}

export const hasLook = (key: (typeof LOOK)[number]) => key in look;

/** The edit being made is what was typed here. */
let own = false;

/** Where the caret was as each picture of the text was typed. */
const carets = new WeakMap<object, number>();
export const caretThen = (step: Step | undefined) =>
  step && carets.get(step.values);

/** What was typed: letters [start, end) become `text`, and the caret is after it. */
export function type(
  at: { start: number; end: number },
  text: string,
  caret: number,
) {
  const { now } = useState.getState();
  const photo = now && usePhotoStore.getState().photos[now.photoId];
  if (!now || !photo) return;
  const time = performance.now();
  const taken = !text;
  // Typed on without a stop, one Undo; what is taken away is another.
  if (time - last.at > PAUSE_MS || (taken !== last.taken && !now.composing)) {
    pauseTyping();
  }
  last = { at: time, taken };
  const { key } = useState.getState().now ?? now;
  const frame = layerFrame(photo);
  // The caret first: what draws the edit finds it where it goes.
  change({
    start: caret,
    end: caret,
    ...NOWHERE,
    styled: false,
    fresh: false,
  });
  own = true;
  usePhotoStore.getState().edit(now.photoId, (doc) => {
    const edit = typeText(doc, now.stepId, at, text, frame, now.style);
    // Where one Undo ends is said by `key` alone.
    return edit && { ...edit, key, mergeAnyTime: true, live: true };
  });
  own = false;
  const typed = stepOf(
    usePhotoStore.getState().photos[now.photoId],
    now.stepId,
  );
  if (typed) carets.set(typed.values, caret);
}

/** Another place in the text, or letters of it. */
export function pickLetters(picked: Partial<PickedLetters>) {
  const { now } = useState.getState();
  if (!now) return;
  const next = { ...NOWHERE, start: now.start, end: now.end, ...picked };
  if (
    next.start === now.start &&
    next.end === now.end &&
    next.back === now.back &&
    next.before === now.before &&
    next.goal === now.goal
  ) {
    return;
  }
  const moved = next.start !== now.start || next.end !== now.end;
  change({
    ...next,
    ...(moved ? { style: null, styled: false, ...anotherUndo() } : {}),
  });
}

export const compose = (composing: Typing['composing']) =>
  change({ composing });

/** What is picked was set in something else. */
export const styledPicked = () => change({ styled: true });

/** What is typed next is set in this. */
export const styleNext = (style: StyleChange<CharacterStyle>) =>
  useState.setState(({ now }) => ({
    now: now && {
      ...now,
      style: { ...now.style, ...style },
      ...anotherUndo(),
    },
  }));

/** The words picked in a text as typing in it ended, until what took its place has begun. */
let picked = '';
export const pickedAsLeft = () => picked;

/** The text is as it is; one with nothing in it goes. */
function leaveText() {
  const { now } = useState.getState();
  if (!now) return;
  picked = Array.from(typedText()).slice(now.start, now.end).join('');
  setTimeout(() => {
    picked = '';
  });
  useState.setState({ now: null });
  const store = usePhotoStore.getState();
  const photo = store.photos[now.photoId];
  const step = stepOf(photo, now.stepId);
  if (!photo || !step) return;
  if (wordsOf(step).trim()) {
    likeNext(photo, step);
    return;
  }
  const added = photo.steps.length;
  if (now.made) store.forgetEdit(now.photoId, now.key);
  const after = usePhotoStore.getState().photos[now.photoId];
  if (after?.steps.length === added && stepOf(after, now.stepId)) {
    store.edit(now.photoId, (doc) =>
      removeStep(
        doc,
        doc.steps.findIndex(({ id }) => id === now.stepId),
      ),
    );
  }
}

/** Ends typing, the text still selected and nothing in hand. */
export function stopTyping() {
  const { now } = useState.getState();
  if (!now) return false;
  leaveText();
  putDown(now.photoId);
  return true;
}

/** The tool is put down, or another taken: what was typed stays. */
export const typingOver = (photoId: string) => {
  if (useState.getState().now?.photoId === photoId) leaveText();
};

// Undone, or an agent's: a text that is gone isn't typed in.
usePhotoStore.subscribe(({ photos }, { photos: before }) => {
  const { now } = useState.getState();
  if (!now || photos === before) return;
  const photo = photos[now.photoId];
  if (photo === before[now.photoId]) return;
  const step = stepOf(photo, now.stepId);
  if (!photo || !step) {
    useState.setState({ now: null });
    if (photo) putDown(now.photoId);
    return;
  }
  const was = stepOf(before[now.photoId], now.stepId);
  if (wordsOf(step) === wordsOf(was)) return;
  if (own) return;
  // Undone, or changed beside the photo: the caret goes to what changed.
  const [to, from] = [wordsOf(step), wordsOf(was)].map((text) =>
    Array.from(text),
  );
  // As long as it was (another case): what is picked still is.
  if (to.length === from.length && now.start < now.end) {
    change({ style: null, key: newKey() });
    return;
  }
  const most = Math.min(to.length, from.length);
  let same = 0;
  while (same < most && to.at(-1 - same) === from.at(-1 - same)) same += 1;
  const at = to.length - same;
  change({ start: at, end: at, ...NOWHERE, style: null, key: newKey() });
});
