import { create } from 'zustand';

/** What a pen's pressure changes of the brushes on the picture: the same of them all, for this visit. */
export const usePen = create<{ size: boolean; cover: boolean }>(() => ({
  size: true,
  cover: false,
}));
