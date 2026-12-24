import { create } from 'zustand';

/** The layer a brush paints on. */
export const PAINT_LAYER = 'layer:paint';

/** The brush's color: the paint's own data (#rrggbb). */
export const usePaint = create<{ color: string }>(() => ({
  color: '#ffffff',
}));
