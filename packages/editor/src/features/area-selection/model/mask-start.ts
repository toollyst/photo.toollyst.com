import { cutoutName, cutoutStart, type MaskStart } from '@photo/doc';

import {
  forgetAssets,
  photoAssets,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';

/*
 * What a cutout its model made cuts by, kept as pixels for the first change
 * of its mask to start from. Drawn as the mask tool is taken, so a stroke
 * waits for as little of it as can be; none of the document until then, and
 * let go of when nothing was changed.
 */

type Start = {
  /** What it was drawn of (`cutoutName`). */
  name: string;
  made: Promise<MaskStart | null>;
  /** Once it is there. */
  start: MaskStart | null;
};

const starts = new Map<string, Start>();

const keyOf = (photoId: string, id: string) => `${photoId} ${id}`;

const letGo = (photoId: string, { made }: Start) =>
  void made.then((start) => {
    if (start?.shape.kind !== 'pixels') return;
    const { asset } = start.shape;
    const used = photoAssets(usePhotoStore.getState(), photoId);
    if (!used.has(asset)) forgetAssets([asset]);
  });

/** Has a cutout's start drawn, unless it is there or on its way: anew for other values. Null where a mask needs none. */
export function startOf(
  photoId: string,
  id: string,
): Promise<MaskStart | null> | null {
  const photo = usePhotoStore.getState().photos[photoId];
  const name = photo && cutoutName(photo, id);
  if (!photo || !name) return null;
  const key = keyOf(photoId, id);
  const known = starts.get(key);
  if (known?.name === name) return known.made;
  if (known) letGo(photoId, known);
  const next: Start = {
    name,
    start: null,
    made: cutoutStart(photo, id, photoPorts(photoId)),
  };
  next.made = next.made.then(
    (start) => {
      next.start = start;
      return start;
    },
    (error: unknown) => {
      // Asked for again with the next stroke.
      if (starts.get(key) === next) starts.delete(key);
      throw error;
    },
  );
  next.made.catch(() => undefined);
  starts.set(key, next);
  return next.made;
}

/** The start of a cutout's mask as it is now, if it is there. */
export function startNow(photoId: string, id: string): MaskStart | null {
  const photo = usePhotoStore.getState().photos[photoId];
  const known = starts.get(keyOf(photoId, id));
  return photo && known?.start && known.name === cutoutName(photo, id)
    ? known.start
    : null;
}

/** Nobody changes that mask now: what was drawn for it goes, unless it is used. */
export function letStartGo(photoId: string, id: string) {
  const key = keyOf(photoId, id);
  const known = starts.get(key);
  if (!known) return;
  starts.delete(key);
  letGo(photoId, known);
}
