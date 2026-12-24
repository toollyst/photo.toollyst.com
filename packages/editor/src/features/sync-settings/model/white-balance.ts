import {
  type FlowProblem,
  type PickedPoint,
  type PickedWhiteBalance,
  whiteBalanceFlow,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  type FlowOutcome,
  photoPorts,
  toldChanged,
  usePhotoStore,
  withCameraData,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { tellHeld } from './held';

/*
 * The white balance dropper: a place of the photo that should be gray made
 * gray by its temperature and tint (doc's `whiteBalanceFlow`, the agent's
 * too), and the person told when that couldn't be done, or not all the way.
 */

/** Tells why a place gives no white balance. True when it did. */
function tellProblem(problem: FlowProblem | { problem: 'changed' }): boolean {
  const say = (title: string, description: string) => {
    toast.add({ type: 'info', title, description });
    return true;
  };
  switch (problem.problem) {
    case 'too-bright':
      return say(
        translate('Too bright to read its color'),
        translate('Pick a gray that isn’t blown out to white.'),
      );
    case 'too-dark':
      return say(
        translate('Too dark to read its color'),
        translate('Pick a lighter gray.'),
      );
    case 'clear':
      return say(
        translate('Nothing of the photo is there'),
        translate('Pick a gray on the photo.'),
      );
    case 'blank':
      return say(
        translate('There is no photo under what you see'),
        translate(
          'The white balance is of the empty canvas. Select what is on it and add White balance over it.',
        ),
      );
    case 'held':
      return tellHeld();
    case 'nothing':
      return say(
        translate('It is gray there already'),
        translate('There was nothing to change.'),
      );
    default:
      return false;
  }
}

/**
 * Sets the photo's temperature and tint so the place `at` (0–1 of the
 * picture) is gray: one undo. What it set, or why not; the person is told.
 */
export async function pickWhiteBalance(
  photoId: string,
  at: PickedPoint,
): Promise<FlowOutcome<PickedWhiteBalance>> {
  const outcome = await withCameraData(photoId, async () => {
    const photo = usePhotoStore.getState().photos[photoId];
    if (!photo) {
      return { done: false, problem: { problem: 'nothing' } } as const;
    }
    return commitFlow(
      photoId,
      await whiteBalanceFlow(photo, at, photoPorts(photoId)),
    );
  });
  if (!outcome.done) {
    if (!toldChanged(outcome)) tellProblem(outcome.problem);
  } else if (outcome.result.short) {
    toast.add({
      type: 'info',
      title: translate('Some of the color cast is left'),
      description: translate('Temperature and tint went as far as they go.'),
    });
  }
  return outcome;
}
