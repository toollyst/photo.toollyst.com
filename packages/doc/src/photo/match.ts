import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { editStepProps } from '../edits';
import { photosRead } from '../photo-refs';

/*
 * The photo a Match color layer takes its colors from.
 */

export const MATCH_TOOL = 'layer:match';

const referenceOf = (step: Step): string | undefined => photosRead([step])[0];

/**
 * Takes the colors of another photo. The first one picked turns Neutralize
 * off: it stood in for a reference, and on, only the light of one would
 * come. Set again after, it stays. Null when it is that photo already.
 */
export function setMatchReference(
  photo: PhotoDocument,
  stepId: string,
  reference: string,
): Edit | null {
  const step = photo.steps.find(({ id }) => id === stepId);
  if (step?.toolId !== MATCH_TOOL) return null;
  const before = referenceOf(step);
  if (before === reference) return null;
  return editStepProps(photo, stepId, [
    ['layer.photos', [reference]],
    ...(before ? [] : [['layer.neutralize', false] as [string, unknown]]),
  ]);
}
