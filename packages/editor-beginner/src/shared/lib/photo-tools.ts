import {
  layerFrame,
  type Photo,
  placeText,
  usePhotoStore,
  zoneSpans,
} from '@photo/editor';
import {
  insertStep,
  ownStep,
  type Step,
  setToolProp,
} from '@photo/engine-director';

import { type DockPop, type PhotoPanel, useBeginner } from '../model/beginner';

/** The tools the photo's own bar works with: they belong to the photo. */
export const PHOTO_TOOLS = {
  crop: 'crop-image',
  adjust: 'adjust-colors',
  auto: 'auto-enhance',
  vignette: 'add-vignette',
  turn: 'rotate-flip',
  cutout: 'remove-background',
} as const;

const PHOTO_TOOL_IDS: readonly string[] = Object.values(PHOTO_TOOLS);

/** Whether a step is one of the photo's own tools (its bar is the photo's). */
export const isPhotoTool = (step: Step | null): boolean =>
  !!step && PHOTO_TOOL_IDS.includes(step.toolId);

/** The photo's own step of a tool (not a look's), if it has one. */
export function photoStep(photoId: string, toolId: string): Step | undefined {
  const photo = usePhotoStore.getState().photos[photoId];
  return photo && ownStep(photo, toolId);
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

/**
 * The photo's own step of a tool, added right on the photo when it has none
 * (what is selected stays, so the next tool is its own too). Returns its id.
 */
export function ensurePhotoStep(
  photoId: string,
  toolId: string,
): string | null {
  const found = photoStep(photoId, toolId);
  if (found) return found.id;
  return (
    usePhotoStore.getState().edit(photoId, (photo, others) => {
      const added = insertStep(photo, {
        toolId,
        index: onPhotoIndex(photo),
        others,
      });
      return added && { ...added, selection: photo.selection };
    }) ?? null
  );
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
  /** Where the tool goes when it is new; right on the photo by default. */
  at: (photo: Photo) => number = onPhotoIndex,
) {
  usePhotoStore.getState().edit(photoId, (photo, others) =>
    setToolProp(photo, {
      toolId,
      path,
      value,
      index: at(photo),
      others,
    }),
  );
}

/**
 * Turning the photo (quarter turns, a flip, straightening): first of all,
 * so the crop's frame is drawn over the turned photo. What is selected (the
 * crop, its frame on the photo) stays selected, as with every photo tool.
 */
export function setTurnProp(photoId: string, prop: string, value: unknown) {
  setPhotoToolProp(photoId, PHOTO_TOOLS.turn, `turn.${prop}`, value, () => 0);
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

/**
 * A dock tool's popover opened above its icon (the others closed): Crop
 * also shows its frame on the photo.
 */
export function openPop(photoId: string, pop: DockPop) {
  const view = useBeginner.getState();
  view.setHand(false);
  view.setSheet(null);
  // Adjusting is the photo's: a tool added stays its own, not a layer's.
  if (pop === 'adjust') openPhotoPanel(photoId, null);
  else if (pop === 'crop') startCrop(photoId);
  else if (view.panel === 'crop') endCrop(photoId);
  else if (view.panel) view.setPanel(null);
  view.setPop(pop);
}

/** The open popover closed; closing Crop ends cropping. */
export function closePop(photoId: string) {
  const view = useBeginner.getState();
  if (view.pop === 'crop') endCrop(photoId);
  view.setPop(null);
}

/** A dock tool pressed again closes its popover. */
export function togglePop(photoId: string, pop: DockPop) {
  if (useBeginner.getState().pop === pop) closePop(photoId);
  else openPop(photoId, pop);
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
