import { create } from 'zustand';

import type { FeedbackKind } from './mail';

type FeedbackState = {
  open: boolean;
  kind: FeedbackKind;
  openFeedback: (kind?: FeedbackKind) => void;
  setOpen: (open: boolean) => void;
};

export const useFeedbackStore = create<FeedbackState>()((set) => ({
  open: false,
  kind: 'idea',
  openFeedback: (kind) =>
    set((state) => ({ open: true, kind: kind ?? state.kind })),
  setOpen: (open) => set({ open }),
}));

/** Opens the form, from anywhere. */
export const openFeedback = () => useFeedbackStore.getState().openFeedback();
