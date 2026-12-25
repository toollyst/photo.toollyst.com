import { type Feature, featuresFor } from '@photo/doc';

import { type Photo, usePhotoStore } from '../../../entities/photo';
import { usePicked } from '../../../features/edit-steps';
import { canBeClear } from './can-be-clear';

const NONE: readonly string[] = [];

/**
 * The features photo `photoId` offers now (doc's `featuresFor`): what its
 * document holds, what is selected and picked, and the photos open. Follows
 * every change, or is of the photo `as` it is given (as it stood when a
 * drag started).
 */
export function useFeatures(photoId: string, as?: Photo): Feature[] {
  const photo = usePhotoStore((s) => as ?? s.photos[photoId]);
  const photos = usePhotoStore((s) => s.order.length);
  const picked = usePicked((s) => (s.photoId === photoId ? s.ids : NONE));
  return photo ? featuresFor(photo, { picked, photos, clear: canBeClear }) : [];
}
