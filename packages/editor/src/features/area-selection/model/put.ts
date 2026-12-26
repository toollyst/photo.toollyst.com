import type { AreaChange, PickMade } from '@photo/doc';
import type { AreaShape } from '@photo/engine';

import { selectByHand as selectShape } from './by-hand';
import { findArea as findSelection } from './find';
import { addMaskShape, findMaskPart } from './mask-by-hand';
import { maskHeld } from './mask-hold';
import type { Thing } from './things';

/*
 * Where what a tool draws or finds goes: the selection, or, while a layer's
 * mask is changed, that mask as one more part of it, combined as it says
 * there. The tools know nothing of it.
 */

/** Takes a shape drawn on the photo; the undo's key of a selection, null when nothing changed, or it went elsewhere. */
export function selectByHand(
  photoId: string,
  shape: AreaShape,
  change: AreaChange,
): string | null {
  if (!maskHeld(photoId)) return selectShape(photoId, shape, change);
  void addMaskShape(photoId, shape);
  return null;
}

/** Finds a thing in the photo, and takes it; what was made of a selection. */
export async function findArea(
  photoId: string,
  thing: Thing,
  shape: AreaShape | (() => Promise<AreaShape | null>),
  change: AreaChange = 'replace',
): Promise<PickMade | null> {
  if (!maskHeld(photoId)) return findSelection(photoId, thing, shape, change);
  await findMaskPart(photoId, thing, shape);
  return null;
}
