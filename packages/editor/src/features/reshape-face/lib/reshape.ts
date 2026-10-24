import { type FaceSettings, type Flow, faceFlow } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';

/**
 * Reshapes face number `face` (1 is the leftmost) of a photo or smooths its
 * skin: `set` its settings, or change them `by` this much (shape −100–100,
 * skin 0–100), in the face's own layer under every other layer. Finds the
 * faces with the model on this device, downloading it the first time. The
 * face layer's id, or null when nothing changed (a toast says why).
 */
export async function reshapeFace(
  photoId: string,
  change: {
    face: number;
    set?: Partial<FaceSettings>;
    by?: Partial<FaceSettings>;
  },
): Promise<string | null> {
  const before = usePhotoStore.getState().photos[photoId];
  if (!before) return null;
  let flow: Flow<string>;
  try {
    flow = await faceFlow(before, change, photoPorts(photoId));
  } catch {
    toast.add({
      type: 'error',
      title: translate('Could not look for faces'),
      description: translate(
        'The face model did not load. Check the connection and try again.',
      ),
    });
    return null;
  }
  const outcome = commitFlow(photoId, flow);
  if (outcome.done) return outcome.result;
  if (toldChanged(outcome)) return null;
  const why = outcome.problem;
  toast.add(
    why.problem === 'no-face'
      ? {
          title: translate('No face found there'),
          description: found(why.count),
        }
      : { title: translate('Nothing changed') },
  );
  return null;
}

/** How many faces the photo has, as a sentence. */
const found = (count: number) =>
  count === 0
    ? translate('No faces were found in this photo.')
    : count === 1
      ? translate('One face was found in this photo.')
      : translate('{count} faces were found in this photo.', { count });
