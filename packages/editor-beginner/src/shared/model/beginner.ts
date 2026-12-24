import { create } from 'zustand';

/** The sheets over the editor: one at a time. */
type Sheet = 'add' | 'export';

type BeginnerState = {
  sheet: Sheet | null;
  /** The photo's light and color, over the dock. */
  adjusting: boolean;
  /** Cutting out the person, under the photo's bar. */
  cutting: boolean;
  /** The layer stack shows names (264 px) or thumbnails only (56 px). */
  stackOpen: boolean;
  /** Every setting of the selected layer, open beside its bar. */
  settings: boolean;
  setSheet: (sheet: Sheet | null) => void;
  setAdjusting: (adjusting: boolean) => void;
  setCutting: (cutting: boolean) => void;
  setStackOpen: (open: boolean) => void;
  setSettings: (open: boolean) => void;
};

/**
 * What the Beginner editor has open: this visit's view, never saved and
 * never undone. The photo's document is the editor's store, and the tool in
 * hand is `useTools`.
 */
export const useBeginner = create<BeginnerState>((set) => ({
  sheet: null,
  adjusting: false,
  cutting: false,
  stackOpen: false,
  settings: false,
  setSheet: (sheet) => set({ sheet }),
  setAdjusting: (adjusting) => set({ adjusting }),
  setCutting: (cutting) => set({ cutting }),
  setStackOpen: (stackOpen) => set({ stackOpen }),
  setSettings: (settings) => set({ settings }),
}));
