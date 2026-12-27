import { insideOf, letGoInsides } from '@photo/editor';
import type { Area } from '@photo/engine';
import { create } from 'zustand';

/** Only what is selected is painted on, while something is: of every brush on the picture, for this visit. */
export const useOnlyInside = create<{ inside: boolean }>(() => ({
  inside: true,
}));

/** What a stroke is kept inside of now. */
export const insideNow = (area: Area | null | undefined): Area | null =>
  (useOnlyInside.getState().inside && area) || null;

/** Draws what is selected before the first stroke that is kept inside it. */
export function watchSelection(photoId: string, area: Area | null) {
  if (!area) return;
  void Promise.resolve(insideOf(photoId, area)).catch(() => {});
  return () => letGoInsides(photoId);
}
