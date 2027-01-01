import { isStepOn, pathOnPicture } from '@photo/doc';
import { msg, type Photo } from '@photo/editor';
import {
  type Size,
  type Touch,
  type Touchable,
  touchables,
} from '@photo/engine';

/** How a line meets what it landed on, as it is said. */
export const TOUCH_SAYS: Readonly<Record<Touch['how'], string>> = {
  tangent: msg('Touches the curve'),
  square: msg('At a right angle'),
};

/**
 * The outlines of the shapes and paths that show, in pixels of the photo,
 * for a line to touch or to stand square to; none while things don't land
 * on each other. `but` is the layer drawn on.
 */
export const touchablesOf = (
  photo: Photo | undefined,
  frame: Size,
  but?: string,
): Touchable[] =>
  !photo || photo.layout?.snap === false
    ? []
    : photo.steps.flatMap((step) =>
        step.id !== but && isStepOn(photo, step)
          ? touchables(pathOnPicture(photo, step.id, frame) ?? [])
          : [],
      );
