import type { Rect, Size } from '@photo/engine';
import { create } from 'zustand';
import {
  FIT_VIEW,
  nextZoom,
  panBy,
  type StageArea,
  type StageView,
} from '../lib/view';

type StageViewState = {
  /** Each photo's zoom and pan on the stage: for this visit only. */
  views: Record<string, StageView>;
  /** The zoom each stage shows at, as laid out: the screen's pixels per image pixel, 1 at 100 % (`screenZoom`). */
  zooms: Record<string, number>;
  /** The part of each picture on its stage (0–1 of it) at 100 % and over; null while it is shown smaller. */
  seen: Record<string, Rect | null>;
  set: (id: string, view: StageView) => void;
  /** Said by the stage after layout, for the zoom readout and the keys. */
  report: (id: string, zoom: number, seen: Rect | null) => void;
};

const sameRect = (a: Rect | null | undefined, b: Rect | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height);

export const useStageView = create<StageViewState>((set) => ({
  views: {},
  zooms: {},
  seen: {},
  set: (id, view) =>
    set((state) => ({ views: { ...state.views, [id]: view } })),
  report: (id, zoom, seen) =>
    set((state) => {
      const same = sameRect(state.seen[id], seen);
      if (state.zooms[id] === zoom && same) return state;
      return {
        zooms: { ...state.zooms, [id]: zoom },
        ...(same ? {} : { seen: { ...state.seen, [id]: seen } }),
      };
    }),
}));

/** A stage's view: fitted until zoomed. */
export const viewOf = (id: string) =>
  useStageView.getState().views[id] ?? FIT_VIEW;

/** A stage as laid out: the room its picture is fitted into, the picture's size, and how many of the screen's pixels are one CSS pixel. */
type Shape = { area: StageArea; image: Size; ratio: number };

const laidOut = new Map<string, Shape>();

export const noteLaidOut = (id: string, shape: Shape) => laidOut.set(id, shape);

/** Moves a stage's picture by stage pixels, as the hand does. */
export function panStage(id: string, dx: number, dy: number) {
  const shape = laidOut.get(id);
  if (!shape) return;
  const { set } = useStageView.getState();
  set(id, panBy(viewOf(id), dx, dy, shape.area, shape.image));
}

/** What zooming a stage by name does: a level in or out, fit, or a zoom (1 is 100%: a pixel of the photo on one of the screen). */
export type ZoomTo = 'in' | 'out' | 'fit' | number;

/** Zooms a stage about its middle. */
export function zoomStage(id: string, to: ZoomTo) {
  const { zooms, set } = useStageView.getState();
  if (to === 'fit') {
    set(id, FIT_VIEW);
    return;
  }
  const view = viewOf(id);
  const now = zooms[id] ?? 1;
  const zoom =
    to === 'in' ? nextZoom(now, 1) : to === 'out' ? nextZoom(now, -1) : to;
  const { ratio = 1 } = laidOut.get(id) ?? {};
  set(id, { zoom: zoom / ratio, center: view.center });
}
