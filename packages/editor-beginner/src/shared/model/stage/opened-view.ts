import {
  type FeatureId,
  heldTool,
  putDown,
  SELECT,
  takeTool,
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
  /** The tool put down for it, in hand again when it is left as it was. */
  tool?: string;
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

/**
 * Opens what a feature asks for from the options of the tool in hand, which
 * would stand in its place: it is put down first (taking or putting one
 * down closes what is open).
 */
export function openForm(photoId: string, view: FeatureId) {
  const tool = heldTool(photoId);
  putDown(photoId);
  openView(photoId, view);
  if (tool === SELECT) return;
  useOpened.setState((opened) => opened && { ...opened, tool }, true);
}

/** Back from it, the tool put down for it in hand again unless it was applied; false when nothing was open. */
export function closeView({ applied = false } = {}): boolean {
  const opened = useOpened.getState();
  if (!opened) return false;
  const { photoId, fromAll, tool } = opened;
  useOpened.setState(
    fromAll ? { photoId, view: 'all', fromAll: false } : null,
    true,
  );
  if (tool && !applied) takeTool(photoId, tool);
  return true;
}

/** Everything opened goes, nothing applied: the values show again. */
export const leaveViews = () => {
  if (useOpened.getState()) useOpened.setState(null, true);
};

/** `leaveViews`, but for the list of them all. */
const leaveForm = () => {
  if (useOpened.getState()?.view !== 'all') leaveViews();
};

// It was about what was selected: something else selected, picked or looked
// at, or a tool taken, and it is gone. An edit of the photo leaves it.
usePhotoStore.subscribe(({ photos }, before) => {
  const id = useOpened.getState()?.photoId;
  if (!id || photos[id] === before.photos[id]) return;
  const [now, then] = [photos[id]?.selection, before.photos[id]?.selection];
  if (now !== then && JSON.stringify(now) !== JSON.stringify(then))
    leaveViews();
  // What it asks for is done to what is selected of the picture.
  else if (before.photos[id]?.area && !photos[id]?.area) leaveForm();
});
usePicked.subscribe(({ ids }, before) => {
  if (ids !== before.ids) leaveViews();
});
useTools.subscribe(({ hands }, before) => {
  const id = useOpened.getState()?.photoId;
  if (id && hands[id]?.tool !== before.hands[id]?.tool) leaveViews();
});
useLooking.subscribe(leaveViews);
