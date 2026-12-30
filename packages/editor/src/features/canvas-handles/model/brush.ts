import { create } from 'zustand';

import { msg } from '../../../shared/i18n';
import type { KeyCommand } from '../../../shared/keymap';

/** Brush diameter, in % of the photo's shorter side. */
export const BRUSH_SIZE = { min: 1, max: 40, default: 8 } as const;

/** The brush's commands in the keymap, as in photo editors: [ and ] its size, ⇧[ and ⇧] how soft it is, X paint or erase. X is one command: with the crop in hand it turns its shape. */
export const BRUSH_KEYS = {
  smaller: { id: 'brush.smaller', what: msg('Smaller brush'), keys: ['['] },
  larger: { id: 'brush.larger', what: msg('Larger brush'), keys: [']'] },
  harder: {
    id: 'brush.harder',
    what: msg('Harder brush'),
    keys: ['shift+]'],
  },
  softer: {
    id: 'brush.softer',
    what: msg('Softer brush'),
    keys: ['shift+['],
  },
  swap: {
    id: 'brush.swap',
    what: msg('Paint or erase, turn a crop'),
    keys: ['x'],
  },
} satisfies Record<string, KeyCommand>;

type Brush = { erase: boolean; size: number };

const FRESH: Brush = { erase: false, size: BRUSH_SIZE.default };

/** Every tool's own brush, by its id, kept while others are in hand. */
const useBrushes = create<Record<string, Brush>>(() => ({}));

export const brushOf = (tool: string): Brush =>
  useBrushes.getState()[tool] ?? FRESH;

/** `brushOf` while rendering. */
export const useBrush = (tool: string): Brush =>
  useBrushes((s) => s[tool] ?? FRESH);

/** Changes a tool's brush: its size, or whether it paints or erases. */
export const setBrush = (tool: string, { erase, size }: Partial<Brush>) => {
  const now = brushOf(tool);
  useBrushes.setState({
    [tool]: {
      erase: erase ?? now.erase,
      size: Math.min(
        BRUSH_SIZE.max,
        Math.max(BRUSH_SIZE.min, size ?? now.size),
      ),
    },
  });
};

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
