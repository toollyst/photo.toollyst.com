import { create } from 'zustand';

/** The sheets over the editor: one at a time. */
type Sheet = 'add' | 'export' | 'find';

type BeginnerState = {
  sheet: Sheet | null;
  setSheet: (sheet: Sheet | null) => void;
  /** The tab Add opens on, when one was asked for by name. */
  tab: string | null;
  showAdd: (tab: string) => void;
};

/**
 * What the Beginner editor has open over the photo: this visit's view,
 * never saved and never undone. The photo's document is the editor's store,
 * the tool in hand is `useTools`, and what is set shows in the column
 * (`useColumn`).
 */
export const useBeginner = create<BeginnerState>((set) => ({
  sheet: null,
  setSheet: (sheet) => set({ sheet, tab: null }),
  tab: null,
  showAdd: (tab) => set({ sheet: 'add', tab }),
}));
