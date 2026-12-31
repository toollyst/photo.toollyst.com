import { type KeyCommand, msg, type Photo } from '@photo/editor';
import type { ClipView } from '@photo/engine';
import { create } from 'zustand';

/** An end of the tones where detail is lost: black, or white. */
export type End = 'shadows' | 'highlights';

/** What is lost, or the edges a sharpening keeps to, shown alone in the photo's place for as long as ⌥ is held in a drag. */
type Alone = {
  photoId: string;
  view: End | 'edges';
  /** The step whose edges; the photo's own when left out. */
  laid?: string | null;
  /** The step whose picture is looked at; the one the histogram counts when left out. */
  after?: (photo: Photo) => string;
};

/**
 * What of the photo's lost tones is shown on it: marked at either end, or
 * one alone. This visit's, the same for every photo, never saved.
 */
export const useClipping = create<{
  shadows: boolean;
  highlights: boolean;
  alone: Alone | null;
}>(() => ({ shadows: false, highlights: false, alone: null }));

export const toggleClipping = (end: End) =>
  useClipping.setState((now) => ({ [end]: !now[end] }));

/** Both ends marked, or neither where either is. */
export const flipClipping = () =>
  useClipping.setState(({ shadows, highlights }) => {
    const on = !(shadows || highlights);
    return { shadows: on, highlights: on };
  });

/** Lightroom's is J, a tool's here: the person gives it one. */
export const CLIPPING_KEY: KeyCommand = {
  id: 'view.clipping',
  what: msg('Lost shadows and highlights'),
  keys: [],
};

const views: readonly ClipView[] = [
  { shadows: true, highlights: true },
  { shadows: true, highlights: false },
  { shadows: false, highlights: true },
];
/** The ends marked as one view, the same object each time; null with neither. */
export const markedView = (marked: Record<End, boolean>): ClipView | null =>
  views.find(
    (view) =>
      typeof view === 'object' &&
      view.shadows === marked.shadows &&
      view.highlights === marked.highlights,
  ) ?? null;

/**
 * Through a drag that a press begins, shows only what is lost while ⌥ is
 * held, pressed before the drag or in the middle of it. A finger has none:
 * the marks are for it. ⌥'s own doing is kept off meanwhile: let go, it
 * would take the keyboard to the window's menu on Windows and Linux.
 * Returns what ends it early.
 */
export function aloneWhileAlt(
  event: Pick<PointerEvent, 'pointerId' | 'pointerType' | 'altKey'>,
  alone: Alone,
): () => void {
  if (event.pointerType === 'touch') return () => {};
  const { pointerId } = event;
  const show = (held: boolean) => {
    if (held !== !!useClipping.getState().alone) {
      useClipping.setState({ alone: held ? alone : null });
    }
  };
  const heard = {
    keydown: (e: KeyboardEvent) => key(e, true),
    keyup: (e: KeyboardEvent) => key(e, false),
    // A key let go of where it isn't heard, in another window.
    pointermove: (e: PointerEvent) => {
      if (e.pointerId === pointerId) show(e.altKey);
    },
    pointerup: (e: PointerEvent) => e.pointerId === pointerId && stop(),
    pointercancel: (e: PointerEvent) => e.pointerId === pointerId && stop(),
    blur: () => show(false),
  };
  const key = (e: KeyboardEvent, down: boolean) => {
    if (e.key !== 'Alt') return;
    e.preventDefault();
    show(down);
  };
  const types = Object.keys(heard) as (keyof typeof heard)[];
  const stop = () => {
    for (const type of types) {
      window.removeEventListener(type, heard[type] as EventListener, true);
    }
    show(false);
  };
  for (const type of types) {
    window.addEventListener(type, heard[type] as EventListener, true);
  }
  show(event.altKey);
  return stop;
}
