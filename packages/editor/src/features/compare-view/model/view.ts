import type { Size } from '@photo/engine';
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
  /** The scale each stage shows at, CSS pixels per image pixel, as laid out. */
  scales: Record<string, number>;
  set: (id: string, view: StageView) => void;
  /** Said by the stage after layout, for the zoom readout and the keys. */
  report: (id: string, scale: number) => void;
};

export const useStageView = create<StageViewState>((set) => ({
  views: {},
  scales: {},
  set: (id, view) =>
    set((state) => ({ views: { ...state.views, [id]: view } })),
  report: (id, scale) =>
    set((state) =>
      state.scales[id] === scale
        ? state
        : { scales: { ...state.scales, [id]: scale } },
    ),
}));

/** A stage's view: fitted until zoomed. */
export const viewOf = (id: string) =>
  useStageView.getState().views[id] ?? FIT_VIEW;

/** Each stage as laid out: the room its picture is fitted into, and the picture's size. */
const laidOut = new Map<string, { area: StageArea; image: Size }>();

export const noteLaidOut = (
  id: string,
  shape: { area: StageArea; image: Size },
) => laidOut.set(id, shape);

/** Moves a stage's picture by stage pixels, as the hand does. */
export function panStage(id: string, dx: number, dy: number) {
  const shape = laidOut.get(id);
  if (!shape) return;
  const { set } = useStageView.getState();
  set(id, panBy(viewOf(id), dx, dy, shape.area, shape.image));
}

/** What zooming a stage by name does: a level in or out, fit, or a scale (1 is 100%). */
export type ZoomTo = 'in' | 'out' | 'fit' | number;

/** Zooms a stage about its middle. */
export function zoomStage(id: string, to: ZoomTo) {
  const { scales, set } = useStageView.getState();
  if (to === 'fit') {
    set(id, FIT_VIEW);
    return;
  }
  const view = viewOf(id);
  const scale = scales[id] ?? 1;
  const zoom =
    to === 'in' ? nextZoom(scale, 1) : to === 'out' ? nextZoom(scale, -1) : to;
  set(id, { zoom, center: view.center });
}
