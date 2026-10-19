import { create } from 'zustand';

import { msg } from '../../../shared/i18n';
import type { KeyCommand } from '../../../shared/keymap';

/** Brush diameter, in % of the photo's shorter side. */
export const BRUSH_SIZE = { min: 1, max: 40, default: 8 } as const;

/** The brush's commands in the keymap, as in photo editors: [ and ] its size (⇧ by 5), X paint or erase. */
export const BRUSH_KEYS = {
  smaller: { id: 'brush.smaller', what: msg('Smaller brush'), keys: ['['] },
  larger: { id: 'brush.larger', what: msg('Larger brush'), keys: [']'] },
  swap: { id: 'brush.swap', what: msg('Paint or erase'), keys: ['x'] },
} satisfies Record<string, KeyCommand>;

type BrushState = {
  erase: boolean;
  size: number;
  setErase: (erase: boolean) => void;
  setSize: (size: number) => void;
};

/** The mask brush, kept while you move between layers. */
export const useBrush = create<BrushState>((set) => ({
  erase: false,
  size: BRUSH_SIZE.default,
  setErase: (erase) => set({ erase }),
  setSize: (size) =>
    set({
      size: Math.min(BRUSH_SIZE.max, Math.max(BRUSH_SIZE.min, size)),
    }),
}));

type MaskOverlayState = {
  /** `null` until the user picks: then brush masks show, others don't. */
  shown: boolean | null;
  setShown: (shown: boolean) => void;
};

/** Whether a mask being edited is drawn tinted over the photo. */
export const useMaskOverlay = create<MaskOverlayState>((set) => ({
  shown: null,
  setShown: (shown) => set({ shown }),
}));

/** A brush needs its painted area in view; a frame or gradient shows its effect. */
export const maskOverlayShown = (shown: boolean | null, kind: string) =>
  shown ?? kind === 'brush';
