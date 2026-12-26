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

import {
  commitFlow,
  type FlowOutcome,
  type Photo,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';
import { msg, translate } from '../../../shared/i18n';
import { making, sayNotDone } from './making';

/*
 * Where a hand sends what is selected once its edge is right (Select and
 * Mask's Output To): each one undo, waiting for the whole of the edge to be
 * worked out, and saying what it made. The selection stays.
 */

/** The selected layer's mask; what shows on a new layer, cut by it; only the old background's color taken from its edge. */
export type AreaOutput = 'mask' | 'layer' | 'clean';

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
  return making(WORKING[to], async () => {
    const done = await make(photo, to);
    if (!done) {
      sayNotDone({
        title: msg('Nothing changed'),
        description: msg('Select a layer first.'),
      });
    }
    return done;
  });
}
