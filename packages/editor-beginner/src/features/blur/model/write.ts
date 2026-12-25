import { editStepProps } from '@photo/doc';
import { usePhotoStore } from '@photo/editor';

/**
 * One of a blur's values, by its prop's path: an undo of its own, or one
 * with those of the same `key` just before it (a number held down).
 */
export const write = (
  photoId: string,
  stepId: string,
  path: string,
  value: unknown,
  key?: string,
) =>
  usePhotoStore.getState().edit(photoId, (photo) => {
    const edit = editStepProps(photo, stepId, [[path, value]]);
    return edit && { ...edit, key: key && `${edit.key}:${key}` };
  });
