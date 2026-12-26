import { photosHeld } from '@photo/doc';

import { usePhotoStore } from '../model/store';

/** Whether another open photo takes its colors from this one (Match color), or has strokes copied from it: closed, it has to stay for that one. */
export const isReference = (photoId: string): boolean =>
  Object.values(usePhotoStore.getState().photos).some(
    ({ id, steps }) => id !== photoId && photosHeld(steps).includes(photoId),
  );
