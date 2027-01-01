import {
  boxToImage,
  type ClippingPath,
  mapPath,
  type Size,
} from '@photo/engine';

import { withLayout } from '../canvas/guides';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { addBoard } from '../edits';
import { PATH_TOOL } from '../read';
import { outlineOf } from './paths';

/*
 * The path a picture's file is cut out by where a layout program places it
 * (Photoshop's Clipping Path): a shape or a path of the photo, seen or
 * hidden, said in the file beside the pixels, which stay whole.
 */

const closedOf = (step: Step | undefined, frame: Size) => {
  const outline = step ? outlineOf(step, frame) : null;
  const path = outline?.path.filter(({ closed }) => closed);
  return outline && path?.length ? { ...outline, path } : null;
};

/** The step whose outline the photo's files are cut by; null when none is, or it is gone. */
export const clippingStepOf = (
  photo: Pick<PhotoDocument, 'steps' | 'layout'>,
): string | null => {
  const id = photo.layout?.clippingPath;
  return id && photo.steps.some((step) => step.id === id) ? id : null;
};

/** Whether a step has an outline to cut by: closed. */
export const canClipFile = (step: Step | undefined) =>
  !!closedOf(step, { width: 1, height: 1 });

/** Cuts the photo's files by a shape or path; null: by none. Null when it is so, or it has no closed outline. */
export function setClippingPath(
  photo: PhotoDocument,
  stepId: string | null,
): Edit<string | null> | null {
  const { clippingPath: now, ...layout } = photo.layout ?? {};
  if (stepId === (now ?? null)) return null;
  const step = photo.steps.find(({ id }) => id === stepId);
  if (stepId && !canClipFile(step)) return null;
  return withLayout(
    photo,
    stepId ? 'Clipping path' : 'No clipping path',
    stepId ? { ...layout, clippingPath: stepId } : layout,
    stepId,
  );
}

/** The path the photo's files are cut by, in 0–1 of its canvas `frame`; null when none. */
export function photoClippingPath(
  photo: PhotoDocument,
  frame: Size,
): ClippingPath | null {
  const id = clippingStepOf(photo);
  const step = photo.steps.find((each) => each.id === id);
  const outline = closedOf(step, frame);
  if (!step || !outline) return null;
  return {
    name:
      step.name ||
      (step.groupId && photo.groups[step.groupId]?.name) ||
      'Path 1',
    path: mapPath(outline.path, (point) =>
      boxToImage(point, outline.box, frame),
    ),
    evenOdd: outline.fillRule === 'evenodd',
  };
}

/** The path a file came with, as a hidden path of the photo which its files are cut by again. */
export function openClippingPath(
  photo: PhotoDocument,
  clipping: ClippingPath,
): Edit<string> | null {
  const name = clipping.name || 'Path 1';
  const made = addBoard(photo, {
    name,
    contents: [
      {
        toolId: PATH_TOOL,
        values: {
          path: clipping.path,
          fillRule: clipping.evenOdd ? 'evenodd' : 'nonzero',
          placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
          strokeWidth: 0,
        },
      },
    ],
    others: [],
  });
  const own = made?.steps.find(
    ({ id, toolId }) =>
      toolId === PATH_TOOL && !photo.steps.some((step) => step.id === id),
  );
  if (!made || !own) return null;
  return {
    ...made,
    label: 'Clipping path',
    steps: made.steps.map((step) =>
      step === own ? { ...step, name, enabled: false } : step,
    ),
    selection: photo.selection,
    layout: { ...photo.layout, clippingPath: own.id },
    result: own.id,
  };
}
