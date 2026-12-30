import { type PhotoDocument, selectAgain, zoneSpans } from '@photo/doc';
import type { Area } from '@photo/engine';

import { usePhotoStore } from '../../../entities/photo';

/*
 * What was selected last of each photo, for as long as it is open, so it can
 * be selected again: ⇧⌘D. It goes when the canvas changes: it is a place on
 * the picture as it was.
 */

const last = new Map<string, Area>();

/** The steps that make the canvas: cropped, turned or resized, they are others. */
const canvasOf = (photo: PhotoDocument) => {
  const [start, end] = zoneSpans(photo).canvas;
  return photo.steps.slice(start, end);
};

function sameCanvas(a: PhotoDocument, b: PhotoDocument): boolean {
  if (a.steps === b.steps) return true;
  const [one, other] = [canvasOf(a), canvasOf(b)];
  return (
    one.length === other.length && one.every((step, at) => step === other[at])
  );
}

usePhotoStore.subscribe(({ photos }, before) => {
  if (photos === before.photos) return;
  for (const [id, then] of Object.entries(before.photos)) {
    const now = photos[id];
    if (now === then) continue;
    if (!now) last.delete(id);
    else if (!sameCanvas(now, then)) last.delete(id);
    else if (then.area && !now.area) last.set(id, then.area);
  }
});

/** Selects it again; false when there is nothing to, or something is selected. */
export function reselect(photoId: string): boolean {
  const area = last.get(photoId);
  if (!area) return false;
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => selectAgain(photo, area)) !== undefined
  );
}
