import { BOARD_TOOL, inGroup, type PhotoDocument, stepOf } from '@photo/doc';
import { create } from 'zustand';

import { type Selection, usePhotoStore } from '../../../entities/photo';

/**
 * Steps picked together with ⇧- or ⌘-click (the stage, the layer stack), for
 * actions on several at once (⌘G, Delete, ⌘J). View state: never saved.
 */
type PickedState = {
  photoId: string | null;
  ids: string[];
  /** The one of them the others line up to, which stays put; null: none is. Gone as other things are picked. */
  still: string | null;
  /** The last thing a person selected alone, said each time: what is selected already may be pressed again. */
  pressed: { photoId: string; selection: Selection } | null;
  /** Adds or takes away a step; the one selected before comes along. */
  toggle: (photoId: string, id: string, selected?: string) => void;
  /** Picks these, e.g. what a box dragged on the canvas touches. */
  pick: (photoId: string, ids: string[]) => void;
  clear: () => void;
};

export const usePicked = create<PickedState>((set, get) => ({
  photoId: null,
  ids: [],
  still: null,
  pressed: null,
  toggle: (photoId, id, selected) => {
    const state = get();
    const start =
      state.photoId === photoId
        ? state.ids
        : selected && selected !== id
          ? [selected]
          : [];
    const ids = start.includes(id)
      ? start.filter((other) => other !== id)
      : [...start, id];
    set({ photoId, ids, still: null });
  },
  pick: (photoId, ids) => set({ photoId, ids: [...new Set(ids)], still: null }),
  clear: () => {
    if (get().ids.length) set({ photoId: null, ids: [], still: null });
  },
}));

/** What was picked on a photo as another came up, and what was selected with it. */
const left = new Map<string, { ids: string[]; selected: string }>();

// Each photo keeps its own while others are looked at. Not once something
// else is selected there or one of them is gone (an agent's edit).
usePhotoStore.subscribe(({ activeId, photos }, before) => {
  if (activeId === before.activeId) return;
  const { photoId, ids } = usePicked.getState();
  const from = photoId ? photos[photoId] : undefined;
  if (from && ids.length > 1) {
    left.set(from.id, { ids, selected: JSON.stringify(from.selection) });
  }
  const photo = activeId ? photos[activeId] : undefined;
  const back = photo && left.get(photo.id);
  if (!photo || !back) return;
  left.delete(photo.id);
  const same =
    back.selected === JSON.stringify(photo.selection) &&
    back.ids.every(
      (id) => photo.groups[id] || photo.steps.some((step) => step.id === id),
    );
  usePicked.setState(
    same
      ? { photoId: photo.id, ids: back.ids, still: null }
      : { photoId: null, ids: [], still: null },
  );
});

/** The steps picked on a photo, when there are two or more. */
export const pickedOn = (photoId: string) => {
  const { photoId: on, ids } = usePicked.getState();
  return on === photoId && ids.length > 1 ? ids : null;
};

/** Which of the things picked a step is one of: itself, or the layer it is on. */
export const pickOf = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  ids: readonly string[],
  stepId: string,
): string | undefined => {
  const step = stepOf(photo, stepId);
  return ids.find((id) => {
    if (id === stepId) return true;
    const own = stepOf(photo, id);
    const layer = own?.toolId === BOARD_TOOL ? own.groupId : id;
    return !!layer && inGroup(photo, step, layer);
  });
};

/**
 * Selects one thing on a photo, as a person does: what was picked together
 * is let go, so what shows is what Delete and the others act on.
 */
export function selectOne(photoId: string, selection: Selection) {
  usePicked.getState().clear();
  usePhotoStore.getState().select(photoId, selection);
  usePicked.setState({ pressed: { photoId, selection } });
}
