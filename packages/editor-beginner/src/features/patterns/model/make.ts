import { patternsMade } from '@photo/doc';
import { pressFeature, usePhotoStore } from '@photo/editor';

import { editPattern } from '../../../shared/model/tools/pattern-edit';

/** What is selected made a pattern, open at once where it repeats: one undo with its making. */
export async function startPattern(photoId: string) {
  const patterns = () => {
    const photo = usePhotoStore.getState().photos[photoId];
    return photo ? patternsMade(photo).map(({ id }) => id) : [];
  };
  const had = new Set(patterns());
  if (!(await pressFeature(photoId, 'make-pattern'))) return;
  const made = patterns().find((id) => !had.has(id));
  if (made) editPattern(photoId, made, null, { made: true });
}
