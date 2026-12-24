import { create } from 'zustand';

/** The sheets over the editor: one at a time. */
type Sheet = 'add' | 'export';

type BeginnerState = {
  sheet: Sheet | null;
  setSheet: (sheet: Sheet | null) => void;
};

/**
 * What the Beginner editor has open over the photo: this visit's view,
 * never saved and never undone. The photo's document is the editor's store,
 * the tool in hand is `useTools`, and what is set shows in the column
 * (`useColumn`).
 */
export const useBeginner = create<BeginnerState>((set) => ({
  sheet: null,
  setSheet: (sheet) => set({ sheet }),
}));
