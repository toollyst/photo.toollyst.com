import type { Photo } from '@photo/editor';
import type { Outline } from '@photo/engine';
import { useEffect } from 'react';

import {
  lookAtMade,
  lookAway,
  useMadeLook,
} from '../../../shared/model/made-look';

/** The shape or path a form is about. */
export const stepOfForm = ({ selection }: Photo): string | null =>
  selection.kind === 'step' ? selection.stepId : null;

/**
 * Outlines on the photo what the form would make of the shape selected, as
 * its values stand (`make`, another for others); what is seen of it.
 */
export function useMade(
  photo: Photo,
  by: string,
  make: (stepId: string) => Promise<Outline[] | null>,
) {
  const stepId = stepOfForm(photo);
  const { id, steps } = photo;
  // biome-ignore lint/correctness/useExhaustiveDependencies: looked at anew as the shapes change too
  useEffect(() => {
    if (stepId) lookAtMade(id, by, () => make(stepId));
  }, [id, by, stepId, steps, make]);
  useEffect(() => lookAway, []);
  return useMadeLook(({ look }) =>
    look?.photoId === id && look.by === by ? look : null,
  );
}
