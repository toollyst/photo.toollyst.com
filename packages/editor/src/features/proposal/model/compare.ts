import { create } from 'zustand';

/** Held down: the preview steps aside and the photo shows as it is. */
export const useProposalCompare = create<{
  holding: boolean;
  setHolding: (holding: boolean) => void;
}>()((set) => ({
  holding: false,
  setHolding: (holding) => set({ holding }),
}));
