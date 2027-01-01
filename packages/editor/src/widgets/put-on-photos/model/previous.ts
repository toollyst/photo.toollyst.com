import { toast } from '@photo/ui/components/toast';

import { usePhotoStore } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { ONE_PHOTOS } from '../lib/words';
import { editsOf } from './edits';
import { runPaste } from './run';

/** The photo that was shown before the one that is, open still or not. */
let previous: string | null = null;
let shown: string | null = null;

usePhotoStore.subscribe(({ activeId }) => {
  if (!activeId || activeId === shown) return;
  previous = shown;
  shown = activeId;
});

/**
 * Puts the edits of the photo shown before on this one, as they are now
 * and without asking: what is one photo's own (its crop, retouching and
 * layers) stays.
 */
export async function pastePrevious(photoId: string) {
  const edits =
    previous && previous !== photoId ? await editsOf(previous) : null;
  const parts = edits?.parts.filter((part) => !ONE_PHOTOS.has(part)) ?? [];
  if (!edits || !parts.length) {
    toast.add({
      type: 'info',
      title: edits
        ? translate('{name} has no edits to paste', {
            name: shortenMiddle(edits.name, 28),
          })
        : translate('No other photo was open before this one'),
    });
    return;
  }
  await runPaste(edits, [photoId], { parts, amount: 100, light: null });
}
