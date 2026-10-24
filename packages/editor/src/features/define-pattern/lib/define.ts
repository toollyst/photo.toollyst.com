import { patternFlow } from '@photo/doc';

import {
  commitFlow,
  type FlowOutcome,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';

/**
 * Define Pattern: the selection (or the whole picture) as it shows, or one
 * layer alone (`from`, a step or a layer's group id) within it, made the
 * picture of a pattern fill: `into` (a pattern fill's step id), or a new
 * pattern fill layer above. One undo; the pattern fill's step id.
 */
export async function definePattern(
  photoId: string,
  { from, into }: { from?: string; into?: string } = {},
): Promise<FlowOutcome<string>> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return { done: false, problem: { problem: 'nothing' } };
  const outcome = commitFlow(
    photoId,
    await patternFlow(photo, { from, into }, photoPorts(photoId)),
  );
  toldChanged(outcome);
  return outcome;
}
