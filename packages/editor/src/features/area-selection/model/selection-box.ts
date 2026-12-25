import type { Rect } from '@photo/engine';

import { type Photo, usePhotoStore } from '../../../entities/photo';
import { maskKey, type Undrawn, useHeldMasks, useUndrawnOf } from './masks';
import { pushBetween } from './pushed';

/** The box round what is selected, by half or more, as its mask tells. */
export type SelectionBox = {
  /** In whole pixels of the picture; null: no pixel of it is in, or it can't be drawn. */
  box: Rect | null;
  /** It is of what is selected now, not of what was until its own mask is there. */
  current: boolean;
  /** Why there is no line round it, nor a box. */
  undrawn: Undrawn | null;
};

/** The part of a box that is on a picture. */
function onPicture(box: Rect, width: number, height: number): Rect | null {
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const right = Math.min(width, box.x + box.width);
  const bottom = Math.min(height, box.y + box.height);
  return right > x && bottom > y
    ? { x, y, width: right - x, height: bottom - y }
    : null;
}

/** `SelectionBox` of a photo on the screen, for as long as something is selected; null until it is known. */
export function useSelectionBox(photoId: string): SelectionBox | null {
  const area = usePhotoStore((s): Photo['area'] => s.photos[photoId]?.area);
  const held = useHeldMasks((s) => s[maskKey(photoId, 'photo')]);
  const undrawn = useUndrawnOf(photoId, 'photo', area);
  if (undrawn) return { box: null, current: true, undrawn };
  if (!area || !held) return null;
  const { bounds, width, height } = held.mask;
  // Pushed since: the box goes with it.
  const by = pushBetween(held.area, area);
  return {
    box:
      bounds &&
      onPicture(
        by ? { ...bounds, x: bounds.x + by.x, y: bounds.y + by.y } : bounds,
        width,
        height,
      ),
    current: !!by,
    undrawn: null,
  };
}
