import { type Feature, featuresFor } from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';
import { usePicked } from '../../../features/edit-steps';

const NONE: readonly string[] = [];

/**
 * The features photo `photoId` offers now (doc's `featuresFor`): what its
 * document holds, what is selected and picked, and the photos open. Follows
 * every change.
 */
export function useFeatures(photoId: string): Feature[] {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const photos = usePhotoStore((s) => s.order.length);
  const picked = usePicked((s) => (s.photoId === photoId ? s.ids : NONE));
  return photo ? featuresFor(photo, { picked, photos }) : [];
}
