import type { PhotoDocument } from '@photo/doc';
import { renderEngine } from '@photo/engine';

import { jobsFor } from '../model/pipeline';
import { usePhotoStore } from '../model/store';
import type { Photo } from '../model/types';

/**
 * The photo as other steps would make it, at the size the screen needs: a
 * LUT or a profile looked at before it is put on. Nothing of the photo
 * changes: not its document, its undo, its work or its results. `assets`
 * are files its steps name that no photo holds, there for this look alone.
 * Rejects when the photo is calculated again meanwhile. The caller closes
 * the picture.
 */
export async function pictureWith(
  photoId: string,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  assets: Readonly<Record<string, Blob>> = {},
): Promise<ImageBitmap> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  void renderEngine.open(photoId, photo.source.blob);
  for (const [id, blob] of Object.entries(assets)) renderEngine.asset(id, blob);
  try {
    return await renderEngine.look(photoId, jobsFor({ ...photo, ...document }));
  } finally {
    for (const id of Object.keys(assets)) renderEngine.asset(id, null);
  }
}

/** How long until a picture is asked for again, while the photo is calculated in between: longer each time. */
const AGAIN_MS = [50, 100, 200, 400, 800] as const;

/**
 * `pictureWith` as soon as it can be: asked for again while the photo is
 * calculated in between, of what `make` says the photo is by then. Null
 * once `wanted` says it isn't any more, the photo is closed, or `make` has
 * nothing. The caller closes the picture.
 */
export async function pictureWithSoon(
  photoId: string,
  make: (photo: Photo) => Pick<PhotoDocument, 'steps' | 'groups'> | null,
  wanted: () => boolean = () => true,
): Promise<ImageBitmap | null> {
  for (let i = 0; wanted(); i++) {
    const photo = usePhotoStore.getState().photos[photoId];
    const document = photo && make(photo);
    if (!document) return null;
    try {
      const picture = await pictureWith(photoId, document);
      if (wanted()) return picture;
      picture.close();
    } catch {
      const wait = AGAIN_MS[Math.min(i, AGAIN_MS.length - 1)];
      await new Promise((next) => setTimeout(next, wait));
    }
  }
  return null;
}
