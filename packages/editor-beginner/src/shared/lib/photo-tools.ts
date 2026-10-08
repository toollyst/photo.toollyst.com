import { layerFrame, placeText, usePhotoStore } from '@photo/editor';
import type { Step } from '@photo/engine-director';

import { type PhotoPanel, useBeginner } from '../model/beginner';

/** The tools the photo's own bar works with: they belong to the photo. */
export const PHOTO_TOOLS = {
  crop: 'crop-image',
  adjust: 'adjust-colors',
  auto: 'auto-enhance',
  cutout: 'remove-background',
} as const;

const PHOTO_TOOL_IDS: readonly string[] = Object.values(PHOTO_TOOLS);

/** Whether a step is one of the photo's own tools (its bar is the photo's). */
export const isPhotoTool = (step: Step | null): boolean =>
  !!step && PHOTO_TOOL_IDS.includes(step.toolId);

/** The photo's step of a tool, if it has one (the first). */
export function photoStep(photoId: string, toolId: string): Step | undefined {
  return usePhotoStore
    .getState()
    .photos[photoId]?.steps.find((step) => step.toolId === toolId);
}

/** The photo (its bottom layer) selected, its bar open at `panel`. */
export function openPhotoPanel(photoId: string, panel: PhotoPanel | null) {
  usePhotoStore.getState().select(photoId, { kind: 'source' });
  useBeginner.getState().setPanel(panel);
}

/**
 * Cropping: the photo's crop selected, so its frame shows over the picture
 * (added, uncropped, when there is none yet).
 */
export function startCrop(photoId: string) {
  const store = usePhotoStore.getState();
  const crop = photoStep(photoId, PHOTO_TOOLS.crop);
  const id = crop?.id ?? store.insertStep(photoId, PHOTO_TOOLS.crop, 0);
  if (id) store.select(photoId, { kind: 'step', stepId: id });
  useBeginner.getState().setPanel('crop');
}

/** Done cropping: back to the photo, its bar closed. */
export function endCrop(photoId: string) {
  openPhotoPanel(photoId, null);
}

/** New text in the middle of the photo, on a layer of its own, selected. */
export function addTextInMiddle(photoId: string): string | null {
  const store = usePhotoStore.getState();
  const photo = store.photos[photoId];
  if (!photo) return null;
  // Not onto the selected layer: each text is a layer people can move.
  store.select(photoId, { kind: 'output' });
  const now = usePhotoStore.getState().photos[photoId];
  return now ? placeText(now, { x: 0.5, y: 0.5 }, layerFrame(now)) : null;
}
