import { create } from 'zustand';

/** First step on top (a pipeline), or newest on top (layers, as in Photoshop). */
export type StepsOrder = 'steps' | 'layers';

const KEY = 'toollyst:steps-order';

type OrderState = {
  order: StepsOrder;
  setOrder: (order: StepsOrder) => void;
  /** Reads the saved order; after mount, so the static HTML stays the same. */
  load: () => void;
};

export const useStepsOrder = create<OrderState>((set) => ({
  order: 'steps',
  setOrder: (order) => {
    set({ order });
    try {
      localStorage.setItem(KEY, order);
    } catch {
      // Private mode: kept for this visit only.
    }
  },
  load: () => {
    try {
      if (localStorage.getItem(KEY) === 'layers') set({ order: 'layers' });
    } catch {
      // No storage: the default stays.
    }
  },
}));
