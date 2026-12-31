import type { Step } from '@photo/doc';
import { putDown, usePhotoStore } from '@photo/editor';
import { useEffect } from 'react';

import { placedBlur } from '../../../shared/model/stage/blur';

/** The blur a tool in hand works on; the tool is put down once it is of another way, or can't be worked on. */
export function usePlaced(photoId: string, method: string): Step | null {
  const step = usePhotoStore(() => placedBlur(photoId, method));
  useEffect(() => {
    if (!step) putDown(photoId);
  }, [step, photoId]);
  return step;
}
