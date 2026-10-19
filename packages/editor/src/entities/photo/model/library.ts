import type { PhotoInfo, Snapshot } from '@photo/doc';

import { usePhotoStore } from './store';

/*
 * What an open photo keeps besides its document: what the person says about
 * it and its snapshots. Neither is an edit (no undo, the photo is not
 * changed); its work and project file keep them.
 */

const put = (
  photoId: string,
  more: { info?: PhotoInfo; snapshots?: Snapshot[] },
) => {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return false;
  usePhotoStore.setState((state) => ({
    photos: { ...state.photos, [photoId]: { ...photo, ...more } },
  }));
  return true;
};

/** Sets what is said about an open photo; false when it isn't open. */
export const setPhotoInfo = (photoId: string, info: PhotoInfo) =>
  put(photoId, { info });

/** Sets an open photo's snapshots; false when it isn't open. */
export const setPhotoSnapshots = (photoId: string, snapshots: Snapshot[]) =>
  put(photoId, { snapshots });
