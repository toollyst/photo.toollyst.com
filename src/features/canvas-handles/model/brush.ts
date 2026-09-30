import { create } from 'zustand';

/** Brush diameter, in % of the photo's shorter side. */
export const BRUSH_SIZE = { min: 1, max: 40, default: 8 } as const;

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
