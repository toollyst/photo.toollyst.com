import { areaHolds, isOutlineArea, renderEngine } from '@photo/engine';

import { layerFrame, usePhotoStore } from '../../../entities/photo';
import { isUndrawn, maskKey, useHeldMasks, useUndrawn } from './masks';
import { type By, pushBetween } from './pushed';

/** The mask of what a photo has selected now, or the one it was pushed from; undefined until it is there. */
function heldNow(photoId: string) {
  const area = usePhotoStore.getState().photos[photoId]?.area;
  const held = useHeldMasks.getState()[maskKey(photoId, 'photo')];
  const by = area && held && pushBetween(held.area, area);
  return by ? { mask: held.mask, by } : undefined;
}

/**
 * Whether a pixel of the picture is in what is selected: at once where
 * outlines tell it, else asked of the mask, which may still be on its way
 * (never when only what it looks at changed: the line shown is asked).
 */
export function selectionHolds(
  photoId: string,
  { x, y }: By,
): boolean | Promise<boolean> {
  const photo = usePhotoStore.getState().photos[photoId];
  const area = photo?.area;
  if (!photo || !area) return false;
  if (isOutlineArea(area)) {
    const { width, height } = layerFrame(photo);
    return areaHolds(
      area,
      (Math.floor(x) + 0.5) / width,
      (Math.floor(y) + 0.5) / height,
    );
  }
  return new Promise((resolve) => {
    let asked = false;
    const ask = () => {
      const held = heldNow(photoId);
      if (asked) return true;
      if (!held) {
        if (!isUndrawn(photoId, area)) return false;
        resolve(false);
        asked = true;
        return true;
      }
      asked = true;
      const { mask, by } = held;
      renderEngine.selections.inside(mask, x - by.x, y - by.y).then(
        (inside) => resolve(inside),
        () => resolve(false),
      );
      return true;
    };
    if (ask()) return;
    const stop = [
      useHeldMasks.subscribe(() => ask() && done()),
      useUndrawn.subscribe(() => ask() && done()),
      // What was selected went meanwhile: the press is on none.
      usePhotoStore.subscribe(({ photos }) => {
        if (photos[photoId]?.area) return;
        resolve(false);
        done();
      }),
    ];
    const done = () => {
      for (const each of stop) each();
    };
  });
}
