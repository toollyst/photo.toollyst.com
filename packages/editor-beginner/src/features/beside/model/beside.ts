import { switchPhoto, usePhotoStore, useStageView } from '@photo/editor';
import { create } from 'zustand';

/*
 * A second view beside the photo worked on: another open photo to match, or
 * the same one, whole while a part of it is worked on. It is looked at and
 * moved, never edited, and the two go together by one view or each by its
 * own. Of the window alone: no edit, and gone with it.
 */

/** The photo worked on itself, whichever that is. */
export const SAME = 'same';

type Beside = {
  /** An open photo, or `SAME`; null: none. */
  of: string | null;
  /** Zoomed, moved and turned as one. */
  linked: boolean;
  /** How much of the room it has, 0–1. */
  share: number;
};

export const LEAST = 0.2;

export const useBeside = create<Beside>(() => ({
  of: null,
  linked: true,
  share: 0.5,
}));

/** The view's name among the stages'. */
export const BESIDE = 'beside';

/** Puts a photo beside: another goes along with the one worked on, the same one stays whole. */
export function putBeside(of: string) {
  useStageView.getState().set(BESIDE, { zoom: null, center: MIDDLE });
  useBeside.setState({ of, linked: of !== SAME });
}
const MIDDLE = { x: 0.5, y: 0.5 };

export const endBeside = () => useBeside.setState({ of: null });

export const shareBeside = (share: number) =>
  useBeside.setState({ share: Math.min(1 - LEAST, Math.max(LEAST, share)) });

export const linkBeside = (linked: boolean) => useBeside.setState({ linked });

/** The next of the open photos, or this one once more where there is no other. */
function another(photoId: string): string {
  const { tabs } = usePhotoStore.getState();
  const at = tabs.indexOf(photoId);
  const next = tabs[at + 1] ?? tabs[at - 1];
  return next && next !== photoId ? next : SAME;
}

export const toggleBeside = (photoId: string) =>
  useBeside.getState().of === null ? putBeside(another(photoId)) : endBeside();

/** The one beside is worked on, and the one that was goes beside it. */
export function swapBeside(photoId: string) {
  const { of } = useBeside.getState();
  if (!of || of === SAME) return;
  useBeside.setState({ of: photoId });
  switchPhoto(of);
}

// The photo beside was closed, or is worked on now: not itself twice by that.
usePhotoStore.subscribe(({ photos, tabs, activeId }, before) => {
  const { of } = useBeside.getState();
  if (!of || of === SAME) return;
  if (!photos[of] || !tabs.includes(of)) endBeside();
  else if (of === activeId && before.activeId && before.activeId !== of) {
    if (tabs.includes(before.activeId)) {
      useBeside.setState({ of: before.activeId });
    } else endBeside();
  }
});
