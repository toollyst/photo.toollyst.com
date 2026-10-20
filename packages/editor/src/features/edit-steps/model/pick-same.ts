import { type SameBy, sameAs } from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';
import { usePicked } from './picked';

/**
 * Illustrator's Select › Same (and Global Edit, `shape`): picks the things
 * on the photo like the step `id` by `by`, it selected, so what is done to
 * several is done to them all. Their ids; none picked when nothing is alike.
 */
export function pickSame(photoId: string, id: string, by: SameBy): string[] {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return [];
  const ids = sameAs(photo, id, by);
  if (!ids.length) return [];
  usePhotoStore.getState().select(photoId, { kind: 'step', stepId: id });
  usePicked.getState().pick(photoId, ids);
  return ids;
}
