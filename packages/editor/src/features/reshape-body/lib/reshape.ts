import { bodyFlow, type Flow } from '@photo/doc';
import type { BodyShape } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';

/**
 * Reshapes body number `body` (1 is the leftmost) of a photo: `set` its
 * settings, or change them `by` this much (−100–100), in the body's own
 * layer under every other layer. Finds the bodies with the model on this
 * device, downloading it the first time. The body layer's id, or null when
 * nothing changed (a toast says why).
 */
export async function reshapeBody(
  photoId: string,
  change: {
    body: number;
    set?: Partial<BodyShape>;
    by?: Partial<BodyShape>;
  },
): Promise<string | null> {
  const before = usePhotoStore.getState().photos[photoId];
  if (!before) return null;
  let flow: Flow<string>;
  try {
    flow = await bodyFlow(before, change, photoPorts(photoId));
  } catch {
    toast.add({
      type: 'error',
      title: translate('Could not look for bodies'),
      description: translate(
        'The body model did not load. Check the connection and try again.',
      ),
    });
    return null;
  }
  const outcome = commitFlow(photoId, flow);
  if (outcome.done) return outcome.result;
  if (toldChanged(outcome)) return null;
  const why = outcome.problem;
  toast.add(
    why.problem === 'no-body'
      ? {
          title: translate('No body found there'),
          description: found(why.count),
        }
      : { title: translate('Nothing changed') },
  );
  return null;
}

/** How many bodies the photo has, as a sentence. */
const found = (count: number) =>
  count === 0
    ? translate('No bodies were found in this photo.')
    : count === 1
      ? translate('One body was found in this photo.')
      : translate('{count} bodies were found in this photo.', { count });
