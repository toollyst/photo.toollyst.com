import { insertStep, ownStep, type Step, setToolProp } from '@photo/doc';
import {
  layerFrame,
  type Photo,
  placeText,
  usePhotoStore,
  zoneSpans,
} from '@photo/editor';

import {
  type DockPop,
  type PhotoPanel,
  useBeginner,
} from '../model/stage/beginner';

/** The layers the photo's own bar works with: they belong to the photo. */
export const PHOTO_LAYERS = {
  crop: 'layer:crop',
  adjust: 'layer:adjust',
  tone: 'layer:tone',
  vignette: 'layer:vignette',
  turn: 'layer:transform',
  cutout: 'layer:cutout',
} as const;

const PHOTO_LAYER_IDS: readonly string[] = Object.values(PHOTO_LAYERS);

/** Whether a step is one of the photo's own layers (its bar is the photo's). */
export const isPhotoLayer = (step: Step | null): boolean =>
  !!step && PHOTO_LAYER_IDS.includes(step.toolId);

/** The photo's own step of a layer kind, if it has one. */
function photoStep(photoId: string, toolId: string): Step | undefined {
  const photo = usePhotoStore.getState().photos[photoId];
  return photo && ownStep(photo, toolId);
}

/**
 * Where a photo's own layer goes: right on the photo, under every layer
 * with things on it (text, shapes, pictures), after the photo's others.
 */
export function onPhotoIndex(photo: Photo): number {
  const [start, end] = zoneSpans(photo).layer;
  for (let index = start; index < end; index++) {
    if (photo.groups[photo.steps[index].groupId ?? '']?.board) return index;
  }
  return end;
}

/**
 * The photo's own step of a layer kind, added right on the photo when it
 * has none (what is selected stays, so the next is its own too). Returns
 * its id.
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
 * Sets a prop of the photo's own layer (`layer.<prop>`), adding the layer
 * right on the photo on the first move: one drag of a slider is one undo.
 */
export function setPhotoProp(
  photoId: string,
  toolId: string,
  path: string,
  value: unknown,
  /** Where the layer goes when it is new; right on the photo by default. */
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
 * crop, its frame on the photo) stays selected, as with every photo layer.
 */
export function setTurnProp(photoId: string, prop: string, value: unknown) {
  setPhotoProp(photoId, PHOTO_LAYERS.turn, `layer.${prop}`, value, () => 0);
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
function startCrop(photoId: string) {
  const store = usePhotoStore.getState();
  const crop = photoStep(photoId, PHOTO_LAYERS.crop);
  // A crop is a canvas step: the store keeps it before every layer.
  const id = crop?.id ?? store.insertStep(photoId, PHOTO_LAYERS.crop, 0);
  if (id) store.select(photoId, { kind: 'step', stepId: id });
  useBeginner.getState().setPanel('crop');
}

/** Done cropping: back to the photo, its bar closed. */
export function endCrop(photoId: string) {
  openPhotoPanel(photoId, null);
}

/**
 * A dock button's popover opened above its icon (the others closed): Crop
 * also shows its frame on the photo.
 */
export function openPop(photoId: string, pop: DockPop) {
  const view = useBeginner.getState();
  view.setHand(false);
  view.setSheet(null);
  // Adjusting is the photo's: what it adds is the photo's own, not a layer's.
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
