import {
  type EdgesFound,
  edgesKeep,
  findEdges,
  type PhotoDocument,
} from '@photo/doc';

import {
  photoFocal35,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';

/**
 * How much of what the photo's lens stretched near its edges is to be taken
 * back, by the faces in it. Null once the photo is closed. `draft`: what an
 * agent proposes of it, whose choice of what is kept straight counts.
 */
export async function findPhotoEdges(
  photoId: string,
  draft?: PhotoDocument,
): Promise<EdgesFound | null> {
  const now = () => usePhotoStore.getState().photos[photoId];
  const photo = now();
  if (!photo) return null;
  const found = await findEdges(photo.source, edgesKeep(draft ?? photo), {
    ...photoPorts(photoId),
    focal35: () => photoFocal35(photoId),
  });
  return now() ? found : null;
}
