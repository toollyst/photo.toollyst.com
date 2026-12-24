import { getFeature } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import { failureSaid, usePhotoStore } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import {
  type FeatureId,
  type FeatureInput,
  FeatureNeeds,
  runFeature,
} from './run-feature';

/** After the 400 ms a flow with its own "working" takes to say it. */
const SLOW_MS = 450;

/**
 * Runs feature `id` for the person who pressed it, and says how it went: it
 * is working (when that takes a while), there was nothing to change, what
 * it needs first, that it failed. What it did itself is seen on the photo,
 * so that is not said. One that speaks for itself (a path's flow, a bake)
 * is left at its own words. True when it changed something.
 */
export async function pressFeature<Id extends FeatureId>(
  photoId: string,
  id: Id,
  input?: FeatureInput<Id>,
): Promise<boolean> {
  const title = translate(getFeature(id)?.name ?? id);
  let spoke = false;
  // The manager has no other way to ask what was said meanwhile.
  const stop = toast[' subscribe'](({ action }) => {
    if (action === 'add') spoke = true;
  });
  let busy: string | null = null;
  const slow = setTimeout(() => {
    if (spoke) return;
    busy = toast.add({
      type: 'loading',
      title,
      description: translate('Working on it…'),
      timeout: 0,
    });
    // Its own, not the feature's.
    spoke = false;
  }, SLOW_MS);
  const edits = usePhotoStore.getState().undoStack;
  try {
    const made = await runFeature(photoId, id, input);
    const changed =
      made !== null &&
      made !== false &&
      usePhotoStore.getState().undoStack !== edits;
    if (!changed && !spoke) {
      toast.add({
        type: 'info',
        title,
        description: translate('There was nothing to change.'),
      });
    }
    return changed;
  } catch (error) {
    if (spoke) return false;
    toast.add(
      error instanceof FeatureNeeds
        ? { type: 'info', title, description: translate(error.message) }
        : {
            type: 'error',
            title,
            description: failureSaid(error, translate('Try again.')),
          },
    );
    return false;
  } finally {
    clearTimeout(slow);
    if (busy) toast.close(busy);
    stop();
  }
}
