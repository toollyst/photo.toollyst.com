import {
  cameraRawFlow,
  mergeLightFlow,
  needsLight,
  type RawSettings,
} from '@photo/doc';
import type { FormValues } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  type FlowOutcome,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';

/*
 * Lightroom's Basic panel on a camera RAW: the photo developed again from
 * the camera data of the RAW file it was opened from (decoded once into an
 * asset that refers to the file, never a copy of it), by a Camera RAW step.
 */

/**
 * Develops a RAW photo with `settings` (what is left out stays): its Camera
 * RAW step's id, or why not (`not-raw`: the photo wasn't opened from a
 * camera RAW file this device can read again). One undo.
 */
export async function developRawPhoto(
  photoId: string,
  settings: RawSettings,
): Promise<FlowOutcome<string>> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return { done: false, problem: { problem: 'nothing' } };
  const outcome = commitFlow(
    photoId,
    await cameraRawFlow(photo, photoPorts(photoId), settings),
  );
  toldChanged(outcome);
  return outcome;
}

/** How long the RAW files of a merge are read before a toast says so. */
const SLOW_MS = 400;

/**
 * Sets a step's values from its form: at once, but for Merge photos taking
 * up the light of other shots, whose camera RAW files are read first (a
 * toast says so while it takes a while, and which one can't be read). One
 * undo either way.
 */
export async function setStepValues(
  photoId: string,
  stepId: string,
  values: FormValues,
): Promise<void> {
  const store = usePhotoStore.getState();
  const photo = store.photos[photoId];
  const step = photo?.steps.find((each) => each.id === stepId);
  if (!photo || !step) return;
  if (!needsLight(step.toolId, step, values)) {
    store.updateStepValues(photoId, stepId, values);
    return;
  }
  let busy: ReturnType<typeof toast.add> | null = null;
  const slow = setTimeout(() => {
    busy = toast.add({
      type: 'loading',
      title: translate('Reading the RAW files…'),
      timeout: 0,
    });
  }, SLOW_MS);
  try {
    const outcome = commitFlow(
      photoId,
      await mergeLightFlow(photo, photoPorts(photoId), { stepId, values }),
    );
    if (toldChanged(outcome) || outcome.done) return;
    if (outcome.problem.problem !== 'raw-gone') return;
    const gone = store.photos[outcome.problem.photo ?? photoId];
    toast.add({
      type: 'error',
      title: translate('Couldn’t read {name}', {
        name: shortenMiddle(gone?.name ?? ''),
      }),
      description: translate(
        'Its RAW file can’t be read on this device. Nothing changed.',
      ),
    });
  } finally {
    clearTimeout(slow);
    if (busy) toast.close(busy);
  }
}
