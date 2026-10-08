import {
  layerFrame,
  type Photo,
  placeText,
  usePhotoStore,
  zoneSpans,
} from '@photo/editor';
import { type Step, setToolProp } from '@photo/engine-director';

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

/**
 * Where a photo tool goes: right on the photo, under every layer (text,
 * shapes, pictures), after a look and the photo's other tools.
 */
export function onPhotoIndex(photo: Photo): number {
  const [start, end] = zoneSpans(photo).layer;
  for (let index = start; index < end; index++) {
    const group = photo.groups[photo.steps[index].groupId ?? ''];
    const outer = group?.parentId ? photo.groups[group.parentId] : group;
    if (group?.board || (outer && !outer.quick)) return index;
  }
  return end;
}

/** The photo's step of a tool, added right on the photo when it has none. Returns its id. */
export function ensurePhotoStep(
  photoId: string,
  toolId: string,
): string | null {
  const store = usePhotoStore.getState();
  const photo = store.photos[photoId];
  if (!photo) return null;
  const found = photoStep(photoId, toolId);
  if (found) return found.id;
  return store.insertStep(photoId, toolId, onPhotoIndex(photo));
}

/**
 * Sets a prop of the photo's tool (`<layer>.<prop>`), adding the tool right
 * on the photo on the first move: one drag of a slider is one undo.
 */
export function setPhotoToolProp(
  photoId: string,
  toolId: string,
  path: string,
  value: unknown,
) {
  usePhotoStore.getState().edit(photoId, (photo, others) =>
    setToolProp(photo, {
      toolId,
      path,
      value,
      index: onPhotoIndex(photo),
      others,
    }),
  );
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
  // A crop is a canvas step: the store keeps it before every layer.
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
