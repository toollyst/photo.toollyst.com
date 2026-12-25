import {
  CLEAN_ALL,
  cleanEdgeFlow,
  featureTargets,
  maskedLayerFlow,
  maskedStepOf,
  maskFlow,
  maskIdOf,
  type PhotoDocument,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  type FlowOutcome,
  failureSaid,
  type Photo,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';
import { msg, translate } from '../../../shared/i18n';
import { holdingLeave } from '../../../shared/lib/leave-holds';

/*
 * Where a hand sends what is selected once its edge is right (Select and
 * Mask's Output To): each one undo, waiting for the whole of the edge to be
 * worked out, and saying what it made. The selection stays.
 */

/** The selected layer's mask; what shows on a new layer, cut by it; only the old background's color taken from its edge. */
export type AreaOutput = 'mask' | 'layer' | 'clean';

/** How long it may take before it says it is working. */
const SLOW_MS = 400;

const WORKING: Record<AreaOutput, string> = {
  mask: msg('Making the mask…'),
  layer: msg('Making the layer…'),
  clean: msg('Taking the color from the edge…'),
};

type Made = { title: string; description?: string };

/** The layer a mask would go on: the one selected, when it can hold one. */
export function maskGoesOn(photo: PhotoDocument): string | null {
  const { layer } = featureTargets(photo);
  return layer ? maskIdOf(photo, layer) : null;
}

/** Makes it, and says how that went. */
async function make(
  photo: Photo,
  to: AreaOutput,
): Promise<{ outcome: FlowOutcome<unknown>; made: Made } | null> {
  const ports = photoPorts(photo.id);
  if (to === 'mask') {
    const { layer } = featureTargets(photo);
    const id = maskGoesOn(photo);
    if (!layer || !id) return null;
    const had = !!maskedStepOf(photo, layer);
    return {
      outcome: commitFlow(photo.id, await maskFlow(photo, [id], ports)),
      made: {
        title: translate('What is selected is the layer’s mask now'),
        description: had
          ? translate('It took the place of the mask it had.')
          : undefined,
      },
    };
  }
  if (to === 'layer') {
    return {
      outcome: commitFlow(photo.id, await maskedLayerFlow(photo, ports)),
      made: {
        title: translate('Made a layer of what is selected'),
        description: translate(
          'The photo under it is as it was, so nothing looks different.',
        ),
      },
    };
  }
  const own = photo.area?.decontaminate;
  return {
    outcome: commitFlow(photo.id, await cleanEdgeFlow(photo, ports)),
    made: {
      title: translate('Took the old background’s color from the edge'),
      description: own
        ? undefined
        : translate(
            'Color fringe was 0, so all of it went: {amount}%. Change it on its layer.',
            { amount: CLEAN_ALL },
          ),
    },
  };
}

/** Sends what a photo has selected there; true when something was made. */
export async function sendSelection(
  photoId: string,
  to: AreaOutput,
): Promise<boolean> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo?.area) return false;
  let busy: string | null = null;
  const slow = setTimeout(() => {
    busy = toast.add({
      type: 'loading',
      title: translate(WORKING[to]),
      timeout: 0,
    });
  }, SLOW_MS);
  const nothing = (description: string) =>
    toast.add({
      type: 'info',
      title: translate('Nothing changed'),
      description,
    });
  try {
    const done = await holdingLeave('bake', () => make(photo, to));
    if (!done) {
      nothing(translate('Select a layer first.'));
      return false;
    }
    const { outcome, made } = done;
    if (!outcome.done) {
      nothing(
        outcome.problem.problem === 'changed'
          ? translate('The layers changed meanwhile. Try again.')
          : translate('Nothing is left of what is selected.'),
      );
      return false;
    }
    toast.add({ type: 'success', ...made });
    return true;
  } catch (error) {
    toast.add({
      type: 'error',
      title: translate('What is selected couldn’t be drawn.'),
      description: failureSaid(error, translate('Try again.')),
    });
    return false;
  } finally {
    clearTimeout(slow);
    if (busy) toast.close(busy);
  }
}
