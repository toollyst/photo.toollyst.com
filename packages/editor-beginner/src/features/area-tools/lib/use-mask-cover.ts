import { type Photo, useMaskHeld, useTools } from '@photo/editor';

import { useValuePress } from '../../../shared/model/value-press';
import {
  coversByItself,
  coversHidden,
  showsCover,
  useMaskView,
} from '../model/mask-tool';

/** How the mask held on a photo is shown over it now. */
export type MaskCover = {
  /** A color over the photo: over where the mask works, or, `hidden`, over what it hides. */
  covers: boolean;
  hidden: boolean;
  /** The mask itself, in black and white, in place of the photo. */
  alone: boolean;
};

const NONE: MaskCover = { covers: false, hidden: false, alone: false };

/**
 * Whether the mask held covers the photo now: as the person switched it, or
 * by itself where that helps. Never while a value of the layer is dragged:
 * that is looked at then.
 */
export function useMaskCover(photo: Photo): MaskCover {
  const hold = useMaskHeld(photo.id);
  const view = useMaskView();
  const valued = useTools((s) => s.following && !s.dragging);
  const pressed = useValuePress((s) => s.on !== null);
  if (!hold || hold.refining) return NONE;
  const { id } = hold;
  return {
    covers:
      !view.alone &&
      !valued &&
      !pressed &&
      showsCover(view, coversByItself(photo, id)),
    hidden: coversHidden(photo, id),
    alone: view.alone,
  };
}
