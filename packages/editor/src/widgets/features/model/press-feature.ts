import { getFeature, isLayerLocked } from '@photo/doc';
import type { AreaShape } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { failureSaid, usePhotoStore } from '../../../entities/photo';
import { findArea, type Thing } from '../../../features/area-selection';
import { selectedLayerIds } from '../../../features/edit-steps';
import type { ExposureMatch } from '../../../features/sync-settings';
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
 * Says how many other photos were matched, with the way back: each has the
 * edit in its own undo, not in that of the photo shown.
 */
function toldMatched(made: readonly ExposureMatch[]) {
  const { undoStack } = usePhotoStore.getState();
  const edits = made
    .filter(({ changed }) => changed)
    .map(({ photoId }) => ({ photoId, edit: undoStack[photoId]?.at(-1) }));
  const undoAll = () => {
    const now = usePhotoStore.getState();
    const left = edits.filter(
      ({ photoId, edit }) => now.undoStack[photoId]?.at(-1) !== edit,
    );
    for (const each of edits) {
      if (!left.includes(each)) now.undo(each.photoId);
    }
    if (left.length) {
      toast.add({
        type: 'info',
        title:
          left.length === 1
            ? translate('1 photo was changed since, and stays as it is')
            : translate(
                '{count} photos were changed since, and stay as they are',
                {
                  count: left.length,
                },
              ),
      });
    }
  };
  toast.add({
    type: 'success',
    title:
      edits.length === 1
        ? translate('Matched the exposure of 1 photo')
        : translate('Matched the exposure of {count} photos', {
            count: edits.length,
          }),
    timeout: 20_000,
    actionProps: { children: translate('Undo all'), onClick: undoAll },
  });
}

/** What is found in the photo, by a press alone. */
const FOUND: Partial<Record<FeatureId, AreaShape & { kind: Thing }>> = {
  'select-subject': { kind: 'subject' },
  'select-sky': { kind: 'sky' },
  'select-focus': { kind: 'focus', range: 50 },
};

/** What of a layer changes nothing of it, so it can be done to a locked one. */
const LEAVES_IT: ReadonlySet<string> = new Set(['select-same', 'linked-copy']);

/** Whether a feature is for the layers selected, and all of them are locked. */
function heldByLock(photoId: string, id: FeatureId): boolean {
  const on = getFeature(id)?.on;
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo || !on || LEAVES_IT.has(id)) return false;
  if (!['layer', 'picture', 'text', 'shape', 'several'].includes(on)) {
    return false;
  }
  const ids = selectedLayerIds(photo);
  return ids.length > 0 && ids.every((each) => isLayerLocked(photo, each));
}

/**
 * Runs feature `id` for the person who pressed it, and says how it went: it
 * is working (when that takes a while), there was nothing to change, what
 * it needs first, that it failed. What it did is seen on the photo, so that
 * is not said, but for what it did to others. One that speaks for itself (a path's flow, a bake)
 * is left at its own words. True when it changed something.
 */
export async function pressFeature<Id extends FeatureId>(
  photoId: string,
  id: Id,
  input?: FeatureInput<Id>,
): Promise<boolean> {
  if (heldByLock(photoId, id)) {
    toast.add({ type: 'info', title: translate('The layer is locked.') });
    return false;
  }
  // A model may be wanted first, and it says for itself what it is doing.
  const found = FOUND[id];
  if (found) return (await findArea(photoId, found.kind, found)) !== null;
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
    if (changed && id === 'match-exposure') {
      toldMatched(made as ExposureMatch[]);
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
