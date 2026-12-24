import {
  inputAt,
  type Photo,
  type PhotoResults,
  usePhotoStore,
  useStepPicture,
  zoneSpans,
} from '../../../entities/photo';

/** The photo as it shows, every layer and before export settings: what an area is drawn on. */
export const shownFrameOf = (photo: Photo, results: PhotoResults | undefined) =>
  inputAt(photo, results, zoneSpans(photo).layer[1]);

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
