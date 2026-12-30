import { areaJob, type MaskNow, maskShapes, maskShapesBox } from '@photo/doc';
import {
  aimedAt,
  layerFrame,
  mapBetween,
  maskHeld,
  moveMask,
  type Photo,
  photoPorts,
  type TurnedBox,
  useMaskHeld,
  usePhotoStore,
} from '@photo/editor';
import {
  type Area,
  areaMatrixShares,
  type Rect,
  type Size,
  stableStringify,
} from '@photo/engine';
import { useEffect } from 'react';
import { create } from 'zustand';

import { maskState } from './mask-tool';

/*
 * The box a mask is moved, sized and turned by: round what it is drawn from,
 * or as a hand left it, turned as it was. This visit's: what is kept is the
 * mask alone.
 */

/** The boxes known, by what they are round; null: there is nothing of it on the picture. */
const useBoxes = create<Record<string, TurnedBox | null>>(() => ({}));
const MOST = 40;

function know(key: string, box: TurnedBox | null) {
  useBoxes.setState((all) => {
    const { [key]: _, ...rest } = all;
    return Object.fromEntries([
      ...Object.entries(rest).slice(1 - MOST),
      [key, box],
    ]);
  }, true);
}

const upright = (rect: Rect, { width, height }: Size): TurnedBox => ({
  x: rect.x * width,
  y: rect.y * height,
  width: rect.width * width,
  height: rect.height * height,
  angle: 0,
});

/** The mask held on a photo, what it is drawn from, and by which name its box is known. */
function heldOn(
  photo: Photo,
): { mask: MaskNow; area: Area; key: string } | null {
  const hold = maskHeld(photo.id);
  const mask = hold && maskState(photo, hold.id).mask;
  const area = mask && maskShapes(mask, hold.row);
  if (!mask || !area?.parts.length) return null;
  const { width, height } = layerFrame(photo);
  return {
    mask,
    area,
    key: `${photo.id} ${width}x${height} ${stableStringify(area)}`,
  };
}

/** Where the box of the mask held is: undefined until it is known, null when there is none. */
export function useMaskBox(photo: Photo): TurnedBox | null | undefined {
  useMaskHeld(photo.id);
  const held = heldOn(photo);
  const key = held?.key ?? '';
  const known = useBoxes((s) => s[key]);
  const frame = layerFrame(photo);
  const told =
    held && known === undefined ? maskShapesBox(held.area, frame) : undefined;
  const ask = !!held && known === undefined && told === undefined;
  useEffect(() => {
    if (!ask) return;
    let wanted = true;
    // Told by its drawing alone: what is found in the picture.
    const at = usePhotoStore.getState().photos[photo.id];
    const now = at && heldOn(at);
    const aimed = aimedAt(photo.id);
    const job = now && aimed && areaJob(aimed, now.area);
    if (!job || now.key !== key) return;
    photoPorts(photo.id)
      .areaBounds(job)
      .then(
        (rect) => {
          if (wanted) know(key, rect && upright(rect, layerFrame(at)));
        },
        (error) => {
          console.warn(error);
          if (wanted) know(key, null);
        },
      );
    return () => {
      wanted = false;
    };
  }, [ask, key, photo.id]);
  if (!held) return null;
  if (known !== undefined) return known;
  return told && upright(told, frame);
}

/** Where the mask was as a hand took it. */
export type MaskFrom = { mask: MaskNow; box: TurnedBox };

export function maskFrom(photoId: string, box: TurnedBox): MaskFrom | null {
  const photo = usePhotoStore.getState().photos[photoId];
  const held = photo && heldOn(photo);
  return held ? { mask: held.mask, box } : null;
}

/** Puts the mask held into another box than `from`'s. */
export function putMask(
  photoId: string,
  { mask, box }: MaskFrom,
  to: TurnedBox,
  press?: string,
) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return;
  const by = areaMatrixShares(mapBetween(box, to), layerFrame(photo));
  if (!moveMask(photoId, mask, by, { press })) return;
  const now = usePhotoStore.getState().photos[photoId];
  const held = now && heldOn(now);
  if (held) know(held.key, to);
}
