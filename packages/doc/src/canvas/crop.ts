import {
  type FormValues,
  FULL_RECT,
  type Rect,
  type Size,
  sameData,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { editStepProps, insertStep } from '../edits';
import { ownStep } from '../photo/own-steps';
import { CROP_TOOL, TURN_TOOL } from '../photo/photo-side';
import { zoneSpans } from '../read';
import { shownFrame } from './crop-frame';
import { NOT_TURNED, type Turn, turnOf } from './turn';

/*
 * Cropping as a person does it: a frame on the photo as it is turned, its
 * shape held or free, the photo leveled under it, and all of it taken back.
 * Each is one edit; what is on the photo stays on it (`settleOn`).
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** What of the photo is kept: 0–1 of it as it is turned, and the ratio that holds. */
export type CropFrame = { area: Rect; aspect: string };

/** What fills the corners a straightened photo leaves empty. */
export type TurnEdges = 'crop' | 'expand' | 'fill';

/** The photo's crop, the last one there is: a photo cropped twice is cropped anew where it was last. */
export function cropStep(photo: Steps): Step | undefined {
  const [start, end] = zoneSpans(photo).canvas;
  return photo.steps
    .slice(start, end)
    .findLast(({ toolId, groupId }) => toolId === CROP_TOOL && !groupId);
}

/** What the photo's crop is set to; all of it, free, when it has none on. */
export function cropOf(photo: Steps): CropFrame {
  const step = cropStep(photo);
  const tool = getTool(CROP_TOOL);
  if (!step?.enabled || !tool) return { area: FULL_RECT, aspect: 'free' };
  const { area, aspect } = valuesOf(tool, step);
  return { area: area as Rect, aspect: String(aspect) };
}

/** The frame as it shows on a picture of `size`: its area, shrunk to its ratio. */
export const cropShown = ({ area, aspect }: CropFrame, size: Size): Rect =>
  shownFrame(area, aspect, size);

/** What fills the corners of the photo once it is straightened. */
export function turnEdges(photo: Steps): TurnEdges {
  const step = ownStep(photo, TURN_TOOL);
  const tool = getTool(TURN_TOOL);
  const edges = tool && step ? valuesOf(tool, step).edges : 'crop';
  return edges as TurnEdges;
}

/**
 * Sets one of the photo's own canvas steps, added when it has none and
 * shown when it was hidden, as one edit; what is selected stays so. Null
 * when it is set so already.
 */
export function setCanvasStep(
  photo: PhotoDocument,
  toolId: string,
  values: FormValues,
  label: string,
  others: string[] = [],
  own: Step | undefined = ownStep(photo, toolId),
): Edit<string> | null {
  const { selection } = photo;
  if (!own) {
    const added = insertStep(photo, { toolId, index: 0, values, others });
    return added && { ...added, label, selection };
  }
  const set = editStepProps(
    photo,
    own.id,
    Object.entries(values).map(([key, value]) => [`layer.${key}`, value]),
  );
  const changed = set?.steps.find(({ id }) => id === own.id);
  if (own.enabled && (!changed || sameData(changed.values, own.values))) {
    return null;
  }
  // Hidden with these values already: showing it is the edit.
  const steps = (set?.steps ?? photo.steps).map((step) =>
    step.id === own.id && !step.enabled ? { ...step, enabled: true } : step,
  );
  return { label, steps, selection, result: own.id };
}

/** Crops the photo to a frame, a ratio, or both. Null when it is cropped so already. */
export function setCrop(
  photo: PhotoDocument,
  next: Partial<CropFrame>,
  others: string[] = [],
): Edit<string> | null {
  const now = cropOf(photo);
  const to = { ...now, ...next };
  if (sameData(to, now)) return null;
  return setCanvasStep(photo, CROP_TOOL, to, 'Crop', others, cropStep(photo));
}

/** Straightens the photo to an angle (−45 to 45, clockwise), or sets what fills its corners then. */
export function straightenTo(
  photo: PhotoDocument,
  next: { angle?: number; edges?: TurnEdges },
  others: string[] = [],
): Edit<string> | null {
  const { angle } = turnOf(photo);
  const to = { angle, edges: turnEdges(photo), ...next };
  if (to.angle === angle && to.edges === turnEdges(photo)) return null;
  return setCanvasStep(photo, TURN_TOOL, to, 'Straighten', others);
}

/** Whether the photo is cropped, turned, mirrored or straightened: there is something to take back. */
export function isFramed(photo: Steps): boolean {
  const { area, aspect } = cropOf(photo);
  return (
    aspect !== 'free' ||
    !sameData(area, FULL_RECT) ||
    !sameData(turnOf(photo) satisfies Turn, NOT_TURNED)
  );
}

/**
 * The photo as it was before it was cropped, turned, mirrored or
 * straightened: those steps gone, one edit. Null when it has none.
 */
export function startCropOver(photo: PhotoDocument): Edit | null {
  const gone = new Set(
    [cropStep(photo), ownStep(photo, TURN_TOOL)].map((step) => step?.id),
  );
  const steps = photo.steps.filter(({ id }) => !gone.has(id));
  if (steps.length === photo.steps.length) return null;
  const { selection } = photo;
  return {
    label: 'Reset crop',
    steps,
    selection:
      selection.kind === 'step' && gone.has(selection.stepId)
        ? { kind: 'source' }
        : selection,
    result: undefined,
  };
}
