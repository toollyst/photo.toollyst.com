import { type Flow, generativeFillFlow, pickVariant } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  generateForPhoto,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { holdingLeave } from '../../../shared/lib/leave-holds';

/** What Generative Fill is asked: words, how many, and the layer to add to. */
export type GenerativeFillRequest = {
  /** What to make, in words (empty: what fits there). */
  prompt: string;
  /** Variations, 1–4 (one by default). */
  count?: number;
  /** The same seed makes the same picture; a new one by default. */
  seed?: number;
  /** A Generated layer to make more variations of. */
  stepId?: string;
};

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

/**
 * Photoshop's Generative Fill by the device's model (the desktop app's
 * generator): the selection filled with what it makes of the picture and
 * the words, as a Generated layer masked to it (one undo); without a
 * selection, a picture made from the words over the canvas (Generate
 * Image); with `stepId`, more variations on that layer. A toast follows it
 * as it goes. The Generated layer's id, or null (a toast says why).
 */
export async function generativeFill(
  photoId: string,
  request: GenerativeFillRequest,
): Promise<string | null> {
  const before = usePhotoStore.getState().photos[photoId];
  if (!before) return null;
  const progress = toast.add({
    type: 'loading',
    title: translate('Generating…'),
    timeout: 0,
  });
  const steps = (done: number, total: number) =>
    toast.update(progress, {
      title: translate('Generating… {percent}%', {
        percent: Math.round((done / Math.max(1, total)) * 100),
      }),
    });
  let flow: Flow<string>;
  try {
    flow = await holdingLeave('bake', () =>
      generativeFillFlow(
        before,
        {
          prompt: request.prompt,
          count: request.count,
          seed: request.seed ?? newSeed(),
          stepId: request.stepId,
        },
        {
          ...photoPorts(photoId),
          generate: (job) => generateForPhoto(photoId, job, steps),
        },
      ),
    );
  } catch {
    toast.update(progress, {
      type: 'error',
      title: translate('Couldn’t generate'),
      description: translate('The model stopped. Try again.'),
      timeout: 6000,
    });
    return null;
  }
  const outcome = commitFlow(photoId, flow);
  if (outcome.done) {
    toast.close(progress);
    return outcome.result;
  }
  const why = outcome.problem.problem;
  toast.update(progress, {
    type: why === 'changed' ? 'info' : 'error',
    title:
      why === 'no-generator'
        ? translate('Generating needs the desktop app')
        : why === 'no-model'
          ? translate('Download the Generate model first')
          : why === 'nothing'
            ? translate('Nothing to fill')
            : translate('Nothing changed'),
    ...(why === 'no-model'
      ? {
          description: translate(
            'It is about 5 GB. Get it in Settings › On this device.',
          ),
        }
      : {}),
    timeout: 6000,
  });
  return null;
}

/** Shows a Generated layer's variation `variant` (from 1): one undo. */
export function pickVariation(
  photoId: string,
  stepId: string,
  variant: number,
): boolean {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => pickVariant(photo, stepId, variant)) !==
    undefined
  );
}
