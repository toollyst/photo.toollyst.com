import { type StageView, useStageView, zoomStage } from '@photo/editor';

/** Where each photo's view was before it was brought to 100 %: for this visit only. */
const before = new Map<string, StageView>();

const HUNDRED = 1;

/** Whether a photo is shown pixel for pixel, or larger, and whether it can be: one that fits at 100 % is already. */
export function useAt100(photoId: string) {
  const scale = useStageView((s) => s.scales[photoId] ?? HUNDRED);
  const fitted = useStageView((s) => (s.views[photoId]?.zoom ?? null) === null);
  return {
    on: !fitted && Math.abs(scale - HUNDRED) < 1e-3,
    can: !fitted || scale < HUNDRED,
    /** Its own pixels are what is seen. */
    inPixels: scale >= HUNDRED,
  };
}

/** Brings what is looked at to 100 %, or back to how it was before that. */
export function toggleAt100(photoId: string, on: boolean) {
  const { views, set } = useStageView.getState();
  if (!on) {
    const now = views[photoId];
    if (now) before.set(photoId, now);
    else before.delete(photoId);
    zoomStage(photoId, HUNDRED);
    return;
  }
  const last = before.get(photoId);
  before.delete(photoId);
  if (last) set(photoId, last);
  else zoomStage(photoId, 'fit');
}
