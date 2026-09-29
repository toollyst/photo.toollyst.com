import { create } from 'zustand';

type SamplesStore = {
  /** The Samples tab is showing (while no photo tab is active). */
  open: boolean;
  setOpen: (open: boolean) => void;
};

/** View state for this tab only: never saved. */
export const useSamplesStore = create<SamplesStore>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));
