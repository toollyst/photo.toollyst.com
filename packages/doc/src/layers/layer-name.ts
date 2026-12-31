import { stepName } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { boardOf, onlyThingOn, ownStepOf } from '../read';

/**
 * What a step is called in the layers' list: its layer's name, when it is
 * alone there or is the layer itself; in English, or as it was named.
 */
export function layerName(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  step: Step,
): string {
  const board = boardOf(photo, step);
  const alone =
    board &&
    (ownStepOf(photo, board.id) === step ||
      onlyThingOn(photo, board.id) === step);
  return (alone && board.name) || stepName(step) || 'Layer';
}
