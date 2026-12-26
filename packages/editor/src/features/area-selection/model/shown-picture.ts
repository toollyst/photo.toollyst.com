import { shownEnd } from '@photo/doc';

import {
  inputAt,
  type Photo,
  type PhotoResults,
  usePhotoStore,
  useStepPicture,
} from '../../../entities/photo';

/** The photo as it shows, every layer and before export settings: what an area is drawn on; of a mask (`below`), what shows under its layer. */
export const shownFrameOf = (
  photo: Photo & { below?: string },
  results: PhotoResults | undefined,
) => inputAt(photo, results, shownEnd(photo));

/** Its picture, pixel for pixel, while `on`; null until it is here. */
export const useShownPicture = (
  photoId: string,
  on: boolean,
): ImageBitmap | null =>
  useStepPicture(
    photoId,
    usePhotoStore(({ photos, results }) => {
      const photo = photos[photoId];
      return on && photo ? shownFrameOf(photo, results[photoId]).key : null;
    }),
  );
