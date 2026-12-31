import { drawnJob, drawnOn } from '@photo/doc';
import { type Photo, photoPorts, usePhotoStore } from '@photo/editor';
import type { Rect } from '@photo/engine';
import { useEffect, useState } from 'react';

/** The box of all that is drawn on a layer, 0–1 of the photo: as it was, until it is known where it is now. Null before that. */
export function useDrawnBox(photo: Photo, layerId: string | null): Rect | null {
  const [seen, setSeen] = useState<{ of: string; box: Rect | null } | null>(
    null,
  );
  const drawn = layerId ? JSON.stringify(drawnOn(photo, layerId)) : null;
  const photoId = photo.id;
  useEffect(() => {
    const now = usePhotoStore.getState().photos[photoId];
    if (!drawn || !layerId || !now) return;
    let live = true;
    const job = drawnJob(now, layerId);
    void (job ? photoPorts(photoId).areaBounds(job) : Promise.resolve(null))
      .catch(() => null)
      .then((box) => {
        if (live) setSeen({ of: layerId, box });
      });
    return () => {
      live = false;
    };
  }, [photoId, layerId, drawn]);
  return seen && seen.of === layerId ? seen.box : null;
}
