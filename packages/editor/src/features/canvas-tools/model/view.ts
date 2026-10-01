import { create } from 'zustand';
import { settings } from '../../../shared/platform';

const KEY = 'toollyst:rulers';

type ViewState = {
  /** Rulers along the canvas, in image pixels. On unless turned off. */
  rulers: boolean;
  toggleRulers: () => void;
  /** Reads the saved choice; after mount, so the static HTML stays the same. */
  load: () => void;
};

export const useCanvasView = create<ViewState>((set, get) => ({
  rulers: true,
  toggleRulers: () => {
    const rulers = !get().rulers;
    set({ rulers });
    try {
      settings().set(KEY, rulers ? '1' : '0');
    } catch {
      // Private mode: kept for this visit only.
    }
  },
  load: () => {
    try {
      if (settings().get(KEY) === '0') set({ rulers: false });
    } catch {
      // No storage: the default stays.
    }
  },
}));
