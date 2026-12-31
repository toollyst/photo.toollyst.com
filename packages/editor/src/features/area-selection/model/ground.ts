import { groundFlow } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import { commitFlow, photoPorts, toldChanged } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { modelsHere } from '../../../shared/models';
import { findFlow } from './find';
import { itemsOf } from './things';

/**
 * Finds the ground behind a layer: its horizon, once the model that tells
 * how far things are is on this device, and how high the camera was by who
 * stands there, when the model that finds bodies is here already (it is not
 * asked for: a camera is mostly held at eye level). False when it didn't,
 * which is said; put at the middle all the same, for a hand to move.
 */
export const findGround = async (
  photoId: string,
  layerId: string,
): Promise<boolean> => {
  const people = await modelsHere(itemsOf('bodies'));
  const found = await findFlow(
    photoId,
    'ground',
    (photo) => {
      const { answer, bodies, frame } = photoPorts(photoId);
      return groundFlow(photo, layerId, {
        answer,
        frame,
        bodies: people ? bodies : async () => [],
      });
    },
    (flow) => {
      const outcome = commitFlow(photoId, flow);
      if (outcome.done) return outcome.result.found;
      toldChanged(outcome);
      return null;
    },
  );
  if (found === false) {
    toast.add({
      type: 'info',
      title: translate('No ground was found'),
      description: translate('Drag the horizon to where it is.'),
    });
  }
  return !!found;
};
