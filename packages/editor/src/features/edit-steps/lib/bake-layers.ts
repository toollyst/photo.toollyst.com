import { mergeReachesUnder } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';
import {
  type Bake,
  bakePhoto,
  failureSaid,
  usePhotoStore,
} from '../../../entities/photo';
import { msg, translate } from '../../../shared/i18n';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { usePicked } from '../model/picked';

/** How long baking may take before it says so. */
const SLOW_MS = 400;

const WORKING = {
  merge: msg('Merging layers…'),
  rasterize: msg('Rasterizing…'),
  stamp: msg('Stamping visible layers…'),
} as const;

const NOTHING = {
  merge: msg('Nothing to merge'),
  rasterize: msg('Nothing to rasterize'),
  stamp: msg('Nothing to stamp'),
} as const;

/**
 * Merges, rasterizes or stamps layers of a photo, as Photoshop's Merge
 * Layers (⌘E), Rasterize and Stamp Visible (⌥⇧⌘E) do, saying when it takes
 * a while and why when it can't. For the screens to call; one undo takes
 * it back.
 */
export async function bakeLayers(
  photoId: string,
  bake: Bake,
): Promise<boolean> {
  let busy: string | null = null;
  const slow = setTimeout(() => {
    busy = toast.add({
      type: 'loading',
      title: translate(WORKING[bake.kind]),
      timeout: 0,
    });
  }, SLOW_MS);
  try {
    const outcome = await holdingLeave('bake', () => bakePhoto(photoId, bake));
    if (outcome.done) return true;
    toast.add({
      type: 'info',
      title: translate(NOTHING[bake.kind]),
      description:
        outcome.reason === 'changed'
          ? translate('The layers changed meanwhile. Try again.')
          : outcome.reason === 'empty'
            ? translate('They draw nothing.')
            : bake.kind === 'merge'
              ? translate(
                  'Pick two or more layers, or one over a layer that draws.',
                )
              : translate('Pick text, a shape, an image or a layer.'),
    });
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
  return false;
}

/**
 * Merges layers (one: with the layer under it). Where one of them mixed
 * with what is under them all, which merging takes away, it says so and
 * offers them merged as they looked.
 */
export async function mergeLayers(photoId: string, ids: string[]) {
  const store = usePhotoStore.getState;
  const photo = store().photos[photoId];
  const reaches = photo && mergeReachesUnder(photo, ids);
  if (!(await bakeLayers(photoId, { kind: 'merge', ids }))) return;
  usePicked.getState().clear();
  const last = store().undoStack[photoId]?.at(-1)?.id;
  if (!reaches || !last) return;
  toast.add({
    type: 'info',
    title: translate('The picture may look different now'),
    description: translate('The merged layers mixed with what is under them.'),
    ...(reaches.seen
      ? {
          actionProps: {
            children: translate('Merge as it looked'),
            onClick: () => {
              // Only right after: else it would take back something else.
              if (store().undoStack[photoId]?.at(-1)?.id !== last) return;
              store().undo(photoId);
              void bakeLayers(photoId, { kind: 'merge', ids, seen: true });
            },
          },
        }
      : {}),
  });
}
