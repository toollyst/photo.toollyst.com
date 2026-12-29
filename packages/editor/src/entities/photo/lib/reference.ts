import { photosRead } from '@photo/doc';

import { usePhotoStore } from '../model/store';

/** Whether another open photo's layers read this one (it is put on it, in its collage, what its colors match): closed, it has to stay for that one. */
export const isReference = (photoId: string): boolean =>
  Object.values(usePhotoStore.getState().photos).some(
    ({ id, steps }) => id !== photoId && photosRead(steps).includes(photoId),
  );
