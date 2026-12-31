import { type SkyReplacement, skyFlow } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import { commitFlow, photoPorts, toldChanged } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { findFlow } from './find';

export type SkyPut = {
  groupId: string;
  skyId: string;
  maskId: string;
  pictureId: string;
};

/**
 * Puts a new sky in, or in place of the one `instead` (a group) has: once
 * the model that finds the sky is on this device, in one way with the rest,
 * and where it belongs. Null when it didn't, which is said: the photo has
 * no sky, or it changed meanwhile.
 */
export const putSky = (
  photoId: string,
  settings: SkyReplacement,
  instead?: string,
): Promise<SkyPut | null> =>
  findFlow(
    photoId,
    'sky',
    (photo) => skyFlow(photo, settings, photoPorts(photoId), instead),
    (flow) => {
      const outcome = commitFlow(photoId, flow);
      if (outcome.done) return outcome.result;
      if (outcome.problem.problem === 'no-sky') {
        toast.add({
          type: 'info',
          title: translate('No sky was found in this photo.'),
        });
      } else toldChanged(outcome);
      return null;
    },
  );
