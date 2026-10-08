import type { Stroke } from '@photo/engine';
import { create } from 'zustand';

/** The sheets over the editor: one at a time. */
export type Sheet = 'add' | 'looks' | 'export';

/** What the photo's own bar has open under its chips. */
export type PhotoPanel = 'adjust' | 'crop' | 'cutout' | 'erase';

type BeginnerState = {
  sheet: Sheet | null;
  /** The layer stack shows names (240 px) or thumbnails only (56 px). */
  stackOpen: boolean;
  panel: PhotoPanel | null;
  /** Strokes painted over what should go, before Done. */
  erase: Stroke[];
  /** Every setting of the selected layer, in a drawer. */
  settings: boolean;
  setSheet: (sheet: Sheet | null) => void;
  setStackOpen: (open: boolean) => void;
  setPanel: (panel: PhotoPanel | null) => void;
  setErase: (strokes: Stroke[]) => void;
  setSettings: (open: boolean) => void;
};

/**
 * What the Beginner editor has open: this visit's view, never saved and
 * never undone. The photo's document is the editor's store.
 */
export const useBeginner = create<BeginnerState>((set) => ({
  sheet: null,
  stackOpen: false,
  panel: null,
  erase: [],
  settings: false,
  setSheet: (sheet) => set({ sheet }),
  setStackOpen: (stackOpen) => set({ stackOpen }),
  // Painting starts over whenever the panel changes.
  setPanel: (panel) => set({ panel, erase: [] }),
  setErase: (erase) => set({ erase }),
  setSettings: (settings) => set({ settings }),
}));
