import { insertStep, ownStep, type Step, setToolProp } from '@photo/doc';
import {
  layerFrame,
  type Photo,
  placeText,
  putDown,
  selectOne,
  toggleTool,
  usePhotoStore,
  zoneSpans,
} from '@photo/editor';

import { useBeginner } from '../model/beginner';
import { showColumnForLayer } from '../model/column';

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
export function photoStep(photoId: string, toolId: string): Step | undefined {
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

/** Puts a prop of the photo's own layer back, one undo of its own right after a drag too. */
export function resetPhotoProp(photoId: string, toolId: string, path: string) {
  usePhotoStore.getState().edit(photoId, (photo, others) => {
    if (!ownStep(photo, toolId)) return null;
    const edit = setToolProp(photo, {
      toolId,
      path,
      value: 0,
      index: onPhotoIndex(photo),
      others,
    });
    return edit && { ...edit, key: undefined, live: undefined };
  });
}

/**
 * Turning the photo (quarter turns, a flip, straightening): first of all,
 * so the crop's frame is drawn over the turned photo. What is selected (the
 * crop, its frame on the photo) stays selected, as with every photo layer.
 */
export function setTurnProp(photoId: string, prop: string, value: unknown) {
  setPhotoProp(photoId, PHOTO_LAYERS.turn, `layer.${prop}`, value, () => 0);
}

/** The photo (its bottom layer) selected alone. */
export const selectPhoto = (photoId: string) =>
  selectOne(photoId, { kind: 'source' });

/** Everything over the photo closed, but the tool in hand. */
const closeAll = () =>
  useBeginner.setState({ sheet: null, adjusting: false, cutting: false });

/**
 * A tool's tile or key: it is taken in hand, or put down when it was, and
 * what was open over the photo closes.
 */
export function pressTool(photoId: string, id: string) {
  closeAll();
  toggleTool(photoId, id);
}

/** Adjusting, over the dock: the photo's own light and color, or closed again. */
export function toggleAdjust(photoId: string) {
  const open = !useBeginner.getState().adjusting;
  closeAll();
  if (!open) return;
  putDown(photoId);
  // What it adds is the photo's own, not a layer's.
  selectPhoto(photoId);
  useBeginner.getState().setAdjusting(true);
}

/** The photo's own values in the column, opened if it is folded. */
export function showPhotoValues(photoId: string) {
  closeAll();
  putDown(photoId);
  selectPhoto(photoId);
  showColumnForLayer();
}

/** Cutting out the person, under the photo's bar, or closed again. */
export function toggleCutting(photoId: string) {
  const open = !useBeginner.getState().cutting;
  closeAll();
  if (!open) return;
  putDown(photoId);
  selectPhoto(photoId);
  useBeginner.getState().setCutting(true);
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
