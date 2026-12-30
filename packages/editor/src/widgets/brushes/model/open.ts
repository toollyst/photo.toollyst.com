import type { AbrLeft } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import { msg, translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { pickFiles } from '../../../shared/lib/pick-files';
import { type BroughtBrushes, bringBrushFiles } from './own-brushes';

/** What of a brush couldn't be brought, as people say it. */
const LEFT_WORDS: Readonly<Record<AbrLeft, string>> = {
  bristles: msg('Bristles that bend are a round tip here.'),
  texture: msg('A texture that isn’t in the file is left out.'),
  smudge: msg('Smudging is told by its own brush here: it paints instead.'),
  count: msg('How many dabs there are doesn’t vary.'),
  control: msg('A wheel or a turning pen changes nothing here.'),
};

/** The brushes of `.abr` files dropped, pasted or picked: among the person's own, and says what became of them. */
export async function openBrushFiles(
  files: readonly File[],
): Promise<BroughtBrushes | null> {
  if (!files.length) return null;
  const busy = toast.add({
    type: 'loading',
    title: translate('Reading brushes…'),
    timeout: 0,
  });
  try {
    const brought = await bringBrushFiles(files);
    const { ids, left, unread } = brought;
    for (const name of unread) {
      toast.add({
        type: 'error',
        title: translate("Couldn't open {name}", { name: shortenMiddle(name) }),
        description: translate('It has no brushes that can be read.'),
      });
    }
    if (ids.length) {
      const words = (Object.keys(left) as AbrLeft[]).map((what) =>
        translate(LEFT_WORDS[what]),
      );
      toast.add({
        type: 'success',
        title:
          ids.length === 1
            ? translate('1 brush added')
            : translate('{count} brushes added', { count: ids.length }),
        description: words.length
          ? words.join(' ')
          : translate('They are among your brushes, for every photo.'),
      });
    }
    return brought;
  } catch (error) {
    toast.add({
      type: 'error',
      title: translate('The brushes couldn’t be kept'),
      description: error instanceof Error ? error.message : undefined,
    });
    return null;
  } finally {
    toast.close(busy);
  }
}

/** Asks for Photoshop brush files, and brings what is in them. */
export async function pickBrushFiles() {
  return openBrushFiles(await pickFiles({ accept: '.abr', multiple: true }));
}
