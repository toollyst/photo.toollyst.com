import {
  DENOISE_TOOL,
  GRADING_TOOL,
  GRAIN_TOOL,
  GRAY_TOOL,
  insertStep,
  LUT_TOOL,
  MIXER_TOOL,
  NOISE_TOOL,
  ownIndex,
  ownStep,
  POINT_COLOR_TOOL,
  SHARPEN_TOOL,
  type Step,
  setToolProp,
} from '@photo/doc';
import {
  layerFrame,
  placeText,
  putDown,
  selectOne,
  toggleTool,
  usePhotoStore,
} from '@photo/editor';

import { useBeginner } from '../model/beginner';
import { showColumnForLayer } from '../model/column';
import { giveHandBack, pressHand } from './lent-hand';

/** The layers the photo's own values and tools work with: they belong to the photo. */
export const PHOTO_LAYERS = {
  crop: 'layer:crop',
  adjust: 'layer:adjust',
  tone: 'layer:tone',
  presence: 'layer:presence',
  calibration: 'layer:calibration',
  gray: GRAY_TOOL,
  mixer: MIXER_TOOL,
  point: POINT_COLOR_TOOL,
  grading: GRADING_TOOL,
  lut: LUT_TOOL,
  levels: 'layer:levels',
  curve: 'layer:curve',
  denoise: DENOISE_TOOL,
  noise: NOISE_TOOL,
  sharpen: SHARPEN_TOOL,
  vignette: 'layer:vignette',
  grain: GRAIN_TOOL,
  turn: 'layer:transform',
  cutout: 'layer:cutout',
} as const;

/** The photo's own step of a layer kind, if it has one. */
export function photoStep(photoId: string, toolId: string): Step | undefined {
  const photo = usePhotoStore.getState().photos[photoId];
  return photo && ownStep(photo, toolId);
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
        index: ownIndex(photo, toolId),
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
  /** Where the layer goes when it is new; its place among the photo's own by default. */
  index?: number,
) {
  usePhotoStore
    .getState()
    .edit(photoId, (photo, others) =>
      setToolProp(photo, { toolId, path, value, index, others }),
    );
}

/**
 * Turning the photo (quarter turns, a flip, straightening): first of all,
 * so the crop's frame is drawn over the turned photo. What is selected (the
 * crop, its frame on the photo) stays selected, as with every photo layer.
 */
export function setTurnProp(photoId: string, prop: string, value: unknown) {
  setPhotoProp(photoId, PHOTO_LAYERS.turn, `layer.${prop}`, value, 0);
}

/** The photo (its bottom layer) selected alone. */
export const selectPhoto = (photoId: string) =>
  selectOne(photoId, { kind: 'source' });

/**
 * A tool's tile or key: it is taken in hand, or put down when it was, and
 * the sheet open over the photo closes. The hand is only lent while an
 * outline's points wait: they, and their tool, are still there after.
 */
export function pressTool(photoId: string, id: string) {
  useBeginner.getState().setSheet(null);
  if (id === 'hand' && pressHand(photoId)) return;
  giveHandBack();
  toggleTool(photoId, id);
}

/** The photo's own values in the column, opened if it is folded. */
export function showPhotoValues(photoId: string) {
  useBeginner.getState().setSheet(null);
  putDown(photoId);
  selectPhoto(photoId);
  showColumnForLayer();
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
