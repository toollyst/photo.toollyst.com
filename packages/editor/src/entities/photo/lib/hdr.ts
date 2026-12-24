import { bringsLightIn } from '@photo/doc';

import type { Photo, PhotoResults } from '../model/types';

/**
 * Whether light brighter than white came into the photo, from its file or
 * by its layers (a merge that keeps the light): an HDR photo. On an SDR
 * screen and in a file of up to 16 bits that light is pressed in under
 * white; any other photo's is cut there, as before.
 */
export const isHdrPhoto = (
  photo: Pick<Photo, 'sourceHdr' | 'steps' | 'groups'>,
): boolean => photo.sourceHdr === true || bringsLightIn(photo);

/**
 * Whether an HDR photo has light past white as it is now: one darkened
 * below it has none left to show. Its file as it was opened has some.
 */
export const showsLight = (
  photo: Photo,
  results: PhotoResults | undefined,
): boolean =>
  isHdrPhoto(photo) &&
  (photo.steps.length ? results?.light === true : photo.sourceHdr === true);
