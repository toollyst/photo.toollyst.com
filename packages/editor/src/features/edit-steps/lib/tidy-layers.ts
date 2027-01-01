import {
  effectLayersFlow,
  type FlattenPart,
  type Flow,
  flattenFlow,
  layerName,
  nameFor,
  type PhotoDocument,
  type Tidied,
  tidyLayers,
  type Untidy,
  untidy,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  failureSaid,
  type Photo,
  type photoPorts as Ports,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';
import { msg, translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { holdingLeave } from '../../../shared/lib/leave-holds';

/*
 * Layers tidied up for the screens: the empty and the hidden ones taken
 * away, effects and masks made pixels, and effects made layers, saying
 * what was done and what was left, with why.
 */

const SLOW_MS = 400;

const LEFT: Record<Tidied['kept'][number]['why'], string> = {
  locked: msg('locked'),
  used: msg('another layer uses it'),
  comp: msg('a layer comp shows it'),
};

const nameIn = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  return translate(step ? layerName(photo, step) : nameFor(photo, id));
};

/** Takes the photo's empty, or hidden, layers away, saying how many, and which stay. */
export function tidyPhoto(photoId: string, what: Untidy): number {
  const { photos, edit } = usePhotoStore.getState();
  const photo = photos[photoId];
  if (!photo) return 0;
  const { kept } = untidy(photo, what);
  const gone = edit(photoId, (now) => tidyLayers(now, what)) ?? 0;
  const stay = kept
    .slice(0, 3)
    .map(({ id, why }) =>
      translate('{name}: {why}', {
        name: shortenMiddle(nameIn(photo, id), 28),
        why: translate(LEFT[why]),
      }),
    )
    .join(' ');
  toast.add({
    type: gone ? 'success' : 'info',
    title: gone
      ? what === 'empty'
        ? gone === 1
          ? translate('Removed 1 empty layer')
          : translate('Removed {count} empty layers', { count: gone })
        : gone === 1
          ? translate('Removed 1 hidden layer')
          : translate('Removed {count} hidden layers', { count: gone })
      : what === 'empty'
        ? translate('There is no empty layer')
        : translate('There is no hidden layer to remove'),
    description: stay
      ? translate('Left: {layers}', { layers: stay })
      : undefined,
    timeout: stay ? 8000 : 2500,
  });
  return gone;
}

/** Runs a flow that draws layers, saying when it takes a while and why when it can't. */
async function drawing<R>(
  photoId: string,
  working: string,
  flow: (photo: Photo, ports: ReturnType<typeof Ports>) => Promise<Flow<R>>,
): Promise<R | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  let busy: string | null = null;
  const slow = setTimeout(() => {
    busy = toast.add({
      type: 'loading',
      title: translate(working),
      timeout: 0,
    });
  }, SLOW_MS);
  try {
    const outcome = commitFlow(
      photoId,
      await holdingLeave('bake', () => flow(photo, photoPorts(photoId))),
    );
    if (outcome.done) return outcome.result;
    if (!toldChanged(outcome)) {
      toast.add({
        type: 'info',
        title: translate('Nothing changed'),
        description: translate('They draw nothing.'),
      });
    }
  } catch (error) {
    toast.add({
      type: 'error',
      title: translate('The layers could not be drawn.'),
      description: failureSaid(error, translate('Try again.')),
    });
  } finally {
    clearTimeout(slow);
    if (busy) toast.close(busy);
  }
  return null;
}

/** The effects, or the masks, of layers (all that have any, or `ids`) made their own pixels. */
export const flattenLayers = (
  photoId: string,
  part: FlattenPart,
  ids?: readonly string[],
) =>
  drawing(
    photoId,
    part === 'effects'
      ? msg('Making the effects pixels…')
      : msg('Making the masks pixels…'),
    (photo, ports) => flattenFlow(photo, part, ports, ids),
  );

/** Each effect of a layer on a layer of its own. */
export const effectsToLayers = (photoId: string, id: string) =>
  drawing(photoId, msg('Putting the effects on layers…'), (photo, ports) =>
    effectLayersFlow(photo, id, ports),
  );
