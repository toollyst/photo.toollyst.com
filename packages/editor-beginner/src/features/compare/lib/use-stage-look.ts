import type { Photo, StageLook } from '@photo/editor';
import type { Size } from '@photo/engine';

import { useBefore } from '../../../shared/model/stage/before';
import {
  useHeldLook,
  useLooked,
  useWatchedLooks,
} from '../../../shared/model/stage/looks';

/**
 * What stands on the stage in the photo's place while it is looked at: the
 * photo as it was while the button or its key is held, without a value
 * while its name is, or what the mouse is on in a grid. Null: the photo.
 */
export function useStageLook(photo: Photo, size: Size): StageLook | null {
  useWatchedLooks(photo.id);
  const held = useHeldLook(photo.id);
  const looked = useLooked(photo.id);
  const before = useBefore(photo, !!held && !held.look, size);
  if (held && !held.look) {
    return before?.there && !before.why
      ? { of: 'before', image: before.image, shown: held.shown }
      : null;
  }
  return looked?.image
    ? {
        of: looked.look.key,
        image: looked.image,
        shown: held?.shown ?? true,
      }
    : null;
}
