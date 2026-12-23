import { toast } from '@photo/ui/components/toast';
import { type Bake, bakePhoto, failureSaid } from '../../../entities/photo';
import { msg, translate } from '../../../shared/i18n';
import { holdingLeave } from '../../../shared/lib/leave-holds';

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
export async function bakeLayers(photoId: string, bake: Bake) {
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
    if (outcome.done) return;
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
}
