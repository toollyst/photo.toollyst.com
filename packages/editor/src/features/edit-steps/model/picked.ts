import { create } from 'zustand';

import { type Selection, usePhotoStore } from '../../../entities/photo';

/**
 * Steps picked together with ⇧- or ⌘-click (the stage, the layer stack), for
 * actions on several at once (⌘G, Delete, ⌘J). View state: never saved.
 */
type PickedState = {
  photoId: string | null;
  ids: string[];
  /** Adds or takes away a step; the one selected before comes along. */
  toggle: (photoId: string, id: string, selected?: string) => void;
  /** Picks these, e.g. what a box dragged on the canvas touches. */
  pick: (photoId: string, ids: string[]) => void;
  clear: () => void;
};

export const usePicked = create<PickedState>((set, get) => ({
  photoId: null,
  ids: [],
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
    set({ photoId, ids });
  },
  pick: (photoId, ids) => set({ photoId, ids: [...new Set(ids)] }),
  clear: () => {
    if (get().ids.length) set({ photoId: null, ids: [] });
  },
}));

/** The steps picked on a photo, when there are two or more. */
export const pickedOn = (photoId: string) => {
  const { photoId: on, ids } = usePicked.getState();
  return on === photoId && ids.length > 1 ? ids : null;
};

/**
 * Selects one thing on a photo, as a person does: what was picked together
 * is let go, so what shows is what Delete and the others act on.
 */
export function selectOne(photoId: string, selection: Selection) {
  usePicked.getState().clear();
  usePhotoStore.getState().select(photoId, selection);
}
