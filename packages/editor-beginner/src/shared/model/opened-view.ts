import {
  type FeatureId,
  usePhotoStore,
  usePicked,
  useTools,
} from '@photo/editor';
import { create } from 'zustand';

import { useLooking } from './looking';

/** What stands in place of the values: every feature, or what one asks for. */
export type View = 'all' | FeatureId;

type Opened = {
  photoId: string;
  view: View;
  /** Opened from the list of them all, so it goes back there. */
  fromAll: boolean;
};

const useOpened = create<Opened | null>(() => null);

const viewOn = (opened: Opened | null, photoId: string): View | null =>
  opened?.photoId === photoId ? opened.view : null;

export const openedView = (photoId: string): View | null =>
  viewOn(useOpened.getState(), photoId);

export const useOpenedView = (photoId: string): View | null =>
  useOpened((opened) => viewOn(opened, photoId));

export function openView(photoId: string, view: View) {
  const fromAll = view !== 'all' && openedView(photoId) === 'all';
  useOpened.setState({ photoId, view, fromAll }, true);
}

/** Back from it, nothing applied; false when nothing was open. */
export function closeView(): boolean {
  const opened = useOpened.getState();
  if (!opened) return false;
  useOpened.setState(
    opened.fromAll ? { ...opened, view: 'all', fromAll: false } : null,
    true,
  );
  return true;
}

/** Everything opened goes, nothing applied: the values show again. */
export const leaveViews = () => {
  if (useOpened.getState()) useOpened.setState(null, true);
};

// It was about what was selected: something else selected, picked or looked
// at, or a tool taken, and it is gone. An edit of the photo leaves it.
usePhotoStore.subscribe(({ photos }, before) => {
  const id = useOpened.getState()?.photoId;
  if (!id || photos[id] === before.photos[id]) return;
  const [now, then] = [photos[id]?.selection, before.photos[id]?.selection];
  if (now !== then && JSON.stringify(now) !== JSON.stringify(then))
    leaveViews();
});
usePicked.subscribe(({ ids }, before) => {
  if (ids !== before.ids) leaveViews();
});
useTools.subscribe(({ hands }, before) => {
  const id = useOpened.getState()?.photoId;
  if (id && hands[id]?.tool !== before.hands[id]?.tool) leaveViews();
});
useLooking.subscribe(leaveViews);
