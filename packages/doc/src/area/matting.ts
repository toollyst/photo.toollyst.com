import { getLayerSpec, layerKindOf, type Rect } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { type Edit, toolStep } from '../edit';
import { BOARD_TOOL, groupSpan, ownStepOf } from '../read';

/*
 * Matting (Photoshop's Layer › Matting) works on what is on a layer, where
 * it is see-through at its edge. Whether it is, is told from the document
 * alone: how the thing on it was cut out. A layer cut by nothing but its
 * own mask has no such edge in it (the mask is put on after all that is on
 * it): its mask's own Decontaminate colors is for that.
 */

const MATTING_TOOL = 'layer:matting';

const masked = ({ values }: Step) =>
  typeof values.mask === 'string' && values.mask !== 'none';

/** Whether a box is all of the canvas, not turned. */
const isWhole = (box: Partial<Rect> & { rotation?: number }) =>
  !box.rotation &&
  (box.x ?? 0) <= 0 &&
  (box.y ?? 0) <= 0 &&
  (box.x ?? 0) + (box.width ?? 1) >= 1 &&
  (box.y ?? 0) + (box.height ?? 1) >= 1;

/**
 * Whether something on layer `groupId` can be see-through at an edge of its
 * own: a cut-out, a thing with a mask of its own, a placed picture whose
 * file can be (`clear`), pixels cut to a selection.
 */
function hasClearEdge(
  photo: PhotoDocument,
  groupId: string,
  clear: (photoId: string) => boolean,
): boolean {
  const own = ownStepOf(photo, groupId);
  return photo.steps.some((step) => {
    const inner =
      step.toolId === BOARD_TOOL &&
      !!step.groupId &&
      photo.groups[step.groupId]?.parent === groupId;
    if ((step.groupId !== groupId && !inner) || step.id === own?.id) {
      return false;
    }
    const kind = layerKindOf(step.toolId);
    const { values } = step;
    if (kind === 'cutout') return values.background === 'transparent';
    if (masked(step) && (inner || getLayerSpec(kind ?? '')?.overlay)) {
      return true;
    }
    if (kind === 'image') {
      return ((values.photos as string[] | undefined) ?? []).some(clear);
    }
    // Pixels don't say whether they are whole: a cut-out has a box of its own.
    return (
      kind === 'bitmap' &&
      !(own && masked(own)) &&
      !isWhole((values.placement as Rect | undefined) ?? {})
    );
  });
}

/** Whether matting has something to do on a layer, and isn't on it yet. */
export const takesMatting = (
  photo: PhotoDocument,
  groupId: string | undefined,
  clear: (photoId: string) => boolean = () => false,
): groupId is string =>
  !!groupId &&
  !!photo.groups[groupId]?.board &&
  !photo.steps.some(
    (step) => step.groupId === groupId && step.toolId === MATTING_TOOL,
  ) &&
  hasClearEdge(photo, groupId, clear);

/** Puts matting on layer `groupId`, over all that is on it. The result is its step's id. */
export function addMatting(
  photo: PhotoDocument,
  groupId: string,
): Edit<string> | null {
  const tool = getTool(MATTING_TOOL);
  const span = groupSpan(photo, groupId);
  if (!tool || !span) return null;
  const step = toolStep(tool, undefined, [], groupId);
  const steps = [...photo.steps];
  steps.splice(span.end + 1, 0, step);
  return {
    label: `Add ${tool.name}`,
    steps,
    selection: { kind: 'step', stepId: step.id },
    result: step.id,
  };
}
