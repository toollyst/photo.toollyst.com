import type { Stroke } from '@photo/engine';
import { create } from 'zustand';

/** The sheets over the editor: one at a time. */
export type Sheet = 'add' | 'export';

/**
 * What the photo is in the middle of: cropping (its frame on the photo), or
 * a panel of the photo's own bar.
 */
export type PhotoPanel = 'crop' | 'cutout' | 'erase';

/** What a dock tool opens right above its icon: one at a time. */
export type DockPop = 'looks' | 'adjust' | 'crop';

type BeginnerState = {
  sheet: Sheet | null;
  pop: DockPop | null;
  /** The layer stack shows names (264 px) or thumbnails only (56 px). */
  stackOpen: boolean;
  panel: PhotoPanel | null;
  /** Strokes painted over what should go, before Done. */
  erase: Stroke[];
  /** Every setting of the selected layer, in a drawer. */
  settings: boolean;
  /** Painting on the selected paint layer with the brush. */
  painting: boolean;
  /** The brush's color: the paint's own data (#rrggbb). */
  paintColor: string;
  /** The hand is picked (H): a press on the stage moves the view. */
  hand: boolean;
  /** Space is held: the hand, for as long as it is. */
  spaceHand: boolean;
  setSheet: (sheet: Sheet | null) => void;
  setPop: (pop: DockPop | null) => void;
  setStackOpen: (open: boolean) => void;
  setPanel: (panel: PhotoPanel | null) => void;
  setErase: (strokes: Stroke[]) => void;
  setSettings: (open: boolean) => void;
  setPainting: (painting: boolean) => void;
  setPaintColor: (color: string) => void;
  setHand: (hand: boolean) => void;
  setSpaceHand: (held: boolean) => void;
};

/**
 * What the Beginner editor has open: this visit's view, never saved and
 * never undone. The photo's document is the editor's store.
 */
export const useBeginner = create<BeginnerState>((set) => ({
  sheet: null,
  pop: null,
  stackOpen: false,
  panel: null,
  erase: [],
  settings: false,
  painting: false,
  paintColor: '#ffffff',
  hand: false,
  spaceHand: false,
  setSheet: (sheet) => set({ sheet }),
  setPop: (pop) => set({ pop }),
  setStackOpen: (stackOpen) => set({ stackOpen }),
  // Painting starts over whenever the panel changes.
  setPanel: (panel) => set({ panel, erase: [] }),
  setErase: (erase) => set({ erase }),
  setSettings: (settings) => set({ settings }),
  setPainting: (painting) => set({ painting }),
  setPaintColor: (paintColor) => set({ paintColor }),
  setHand: (hand) => set({ hand }),
  setSpaceHand: (spaceHand) => set({ spaceHand }),
}));
