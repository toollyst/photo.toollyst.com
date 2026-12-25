import type { PhotoDocument } from '@photo/doc';
import { renderEngine } from '@photo/engine';

import { jobsFor } from '../model/pipeline';
import { usePhotoStore } from '../model/store';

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
