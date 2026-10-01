import { create } from 'zustand';
import {
  createJSONStorage,
  persist,
  type StateStorage,
} from 'zustand/middleware';
import { windowPanels } from '../../../shared/panels';
import { settings } from '../../../shared/platform';
import { LAYOUT_STORAGE_KEY } from './document';

/*
 * The layout in the platform's settings. Looked up on every call, because the
 * store is created before the distribution registers its platform. Blocked
 * storage: the layout still changes until the page closes.
 */
const layoutStorage: StateStorage = {
  getItem: (key) => {
    try {
      return settings().get(key);
    } catch {
      return null;
    }
  },
  setItem: (key, value) => {
    try {
      settings().set(key, value);
    } catch {
      // Kept for this visit only.
    }
  },
  removeItem: (key) => {
    try {
      settings().remove(key);
    } catch {
      // Nothing was kept.
    }
  },
};

/** A docked window, by its panel's id (shared/panels). */
export type Pane = string;
/** The view a phone shows: a panel with a tab in the bottom bar, by its id. */
export type MobileView = string;

/** Windows show until hidden, so a new panel needs no saved entry. */
export const isPaneShown = (panes: Record<Pane, boolean>, pane: Pane) =>
  panes[pane] !== false;

/** Whether either window of a side column shows. */
export const isSideShown = (
  panes: Record<Pane, boolean>,
  side: 'left' | 'right',
) =>
  windowPanels().some(
    (panel) => panel.side === side && isPaneShown(panes, panel.id),
  );

/** The narrowest a side column gets still fits every label on one line. */
const WIDTH = { min: 280, max: 480 };
const RATIO = { min: 0.15, max: 0.85 };

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

type LayoutState = {
  panes: Record<Pane, boolean>;
  leftWidth: number;
  rightWidth: number;
  /** Share of the left column taken by Photos (the rest is Steps). */
  photosRatio: number;
  /** Share of the right column taken by Tools (the rest is Settings). */
  toolsRatio: number;
  /** Which view fills the screen below the `lg` breakpoint. */
  mobileView: MobileView;
};

type LayoutActions = {
  togglePane: (pane: Pane) => void;
  toggleSide: (side: 'left' | 'right') => void;
  showPane: (pane: Pane) => void;
  resizeColumn: (side: 'left' | 'right', delta: number) => void;
  resizeStack: (
    side: 'left' | 'right',
    delta: number,
    columnHeight: number,
  ) => void;
  setMobileView: (view: MobileView) => void;
  reset: () => void;
};

const DEFAULT_LAYOUT: LayoutState = {
  panes: {},
  leftWidth: 300,
  rightWidth: 300,
  // Layers gets the room: it is where the work is, as in Photoshop.
  photosRatio: 0.32,
  toolsRatio: 0.44,
  mobileView: 'canvas',
};

export const useLayoutStore = create<LayoutState & LayoutActions>()(
  persist(
    (set) => ({
      ...DEFAULT_LAYOUT,

      togglePane: (pane) =>
        set((state) => ({
          panes: { ...state.panes, [pane]: !isPaneShown(state.panes, pane) },
        })),

      toggleSide: (side) =>
        set((state) => {
          const visible = !isSideShown(state.panes, side);
          const panes = { ...state.panes };
          for (const panel of windowPanels()) {
            if (panel.side === side) panes[panel.id] = visible;
          }
          return { panes };
        }),

      showPane: (pane) =>
        set((state) => ({ panes: { ...state.panes, [pane]: true } })),

      resizeColumn: (side, delta) =>
        set((state) =>
          side === 'left'
            ? {
                leftWidth: clamp(state.leftWidth + delta, WIDTH.min, WIDTH.max),
              }
            : {
                rightWidth: clamp(
                  state.rightWidth - delta,
                  WIDTH.min,
                  WIDTH.max,
                ),
              },
        ),

      resizeStack: (side, delta, columnHeight) =>
        set((state) => {
          if (columnHeight <= 0) return {};
          const key = side === 'left' ? 'photosRatio' : 'toolsRatio';
          return {
            [key]: clamp(
              state[key] + delta / columnHeight,
              RATIO.min,
              RATIO.max,
            ),
          };
        }),

      setMobileView: (mobileView) => set({ mobileView }),

      reset: () => set({ ...DEFAULT_LAYOUT }),
    }),
    {
      name: LAYOUT_STORAGE_KEY,
      storage: createJSONStorage(() => layoutStorage),
      // Rehydrated after mount so the server HTML and first client render match.
      skipHydration: true,
      // Older saves may hold widths from before the current limits.
      merge: (saved, current) => {
        const state = { ...current, ...(saved as Partial<LayoutState>) };
        return {
          ...state,
          leftWidth: clamp(state.leftWidth, WIDTH.min, WIDTH.max),
          rightWidth: clamp(state.rightWidth, WIDTH.min, WIDTH.max),
        };
      },
      partialize: ({
        panes,
        leftWidth,
        rightWidth,
        photosRatio,
        toolsRatio,
      }) => ({
        panes,
        leftWidth,
        rightWidth,
        photosRatio,
        toolsRatio,
      }),
    },
  ),
);
