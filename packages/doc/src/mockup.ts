import {
  movesPicture,
  type Placement,
  type Rect,
  type Size,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { distortStep } from './distort';
import type { PhotoDocument, Step } from './document';
import { type Edit, toolStep } from './edit';
import { groupIntoBoard } from './edits';
import { drawnBounds } from './fit-canvas';
import { groupSpan, isStepLocked, ownStepOf } from './read';

/*
 * Illustrator's Mockup, and Photoshop's design on a shirt: a layer's art
 * put on something in the photo at four corners, taking its shading and
 * bending with its folds. Nothing new: the art's layer shows only its art
 * (`source`) bent onto the corners (as a smart object), in a layer that
 * multiplies it with what is under, with a Displace over it moved by the
 * picture under, smoothed and around its average light. Each part stays a
 * layer and its values, to change by hand.
 */

/** How far the folds move the art, as Displace's scales; 10 at first. */
export const MOCKUP_STRENGTH = 10;

/**
 * The layer `id` (a layer's id, or its own step's) put on the photo at
 * `corners` (4 points, 0–1 of the picture, from top left, clockwise),
 * multiplied with what is under it and bent by its folds `strength` (0–100)
 * much. One undo; the result is the id of the layer holding it. Null when
 * it is not a layer, is locked, draws nothing, is moved already, or the
 * corners don't make a box.
 */
export function makeMockup(
  photo: PhotoDocument,
  id: string,
  corners: readonly number[],
  frame: Size,
  strength = MOCKUP_STRENGTH,
): Edit<string> | null {
  const groupId = photo.groups[id]
    ? id
    : photo.steps.find((step) => step.id === id)?.groupId;
  const group = groupId ? photo.groups[groupId] : undefined;
  const own = group ? ownStepOf(photo, group.id) : undefined;
  if (!group?.board || !own || isStepLocked(photo, own)) return null;
  const placement = own.values.placement as Placement | undefined;
  if (placement && movesPicture(placement, own.values.source as Rect)) {
    return null;
  }
  const bounds = drawnBounds(photo, frame, [group.id]);
  if (!bounds) return null;
  const box: Rect = {
    x: bounds.left / frame.width,
    y: bounds.top / frame.height,
    width: (bounds.right - bounds.left) / frame.width,
    height: (bounds.bottom - bounds.top) / frame.height,
  };
  // The layer shows only its art, where it is: then its corners bend it.
  const shown: PhotoDocument = {
    ...photo,
    steps: photo.steps.map((step) =>
      step.id === own.id
        ? {
            ...step,
            values: {
              ...step.values,
              source: box,
              placement: { ...box, rotation: 0 },
            },
          }
        : step,
    ),
  };
  const bent = distortStep(shown, group.id, corners, frame);
  if (!bent) return null;
  const wrapped = groupIntoBoard(
    { ...shown, steps: bent.steps },
    [group.id],
    `${group.name} mockup`,
  );
  const groups = wrapped?.groups;
  const outer = groups?.[group.id]?.parent;
  const displace = getTool('layer:displace');
  if (!wrapped || !groups || !outer || !displace) return null;
  const outerOwn = ownStepOf({ steps: wrapped.steps }, outer);
  const span = groupSpan({ steps: wrapped.steps, groups }, outer);
  if (!outerOwn || !span) return null;
  const folds: Step = toolStep(
    displace,
    {
      from: 'under',
      centered: true,
      smooth: 2,
      horizontal: strength,
      vertical: strength,
    },
    [],
    outer,
  );
  const steps = wrapped.steps.map((step) =>
    step.id === outerOwn.id
      ? { ...step, values: { ...step.values, blend: 'multiply' } }
      : step,
  );
  steps.splice(span.end + 1, 0, folds);
  return {
    label: 'Mockup',
    steps,
    groups,
    selection: { kind: 'group', groupId: outer },
    result: outer,
  };
}
