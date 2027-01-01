import { toast } from '@photo/ui/components/toast';

import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { pickFiles } from '../../../shared/lib/pick-files';
import { addLenses, type LensesAdded } from './own-lenses';

/** The lenses of .lcp files dropped, opened or picked come among the person's own, and what came is said. */
export async function openLensFiles(
  files: readonly File[],
): Promise<LensesAdded | null> {
  if (!files.length) return null;
  const added = await addLenses(files);
  const { names, unread, kept } = added;
  for (const name of unread) {
    toast.add({
      type: 'error',
      title: translate("Couldn't open {name}", { name: shortenMiddle(name) }),
      description: translate('It isn’t a lens profile with a lens in it.'),
    });
  }
  if (names.length) {
    toast.add({
      type: kept ? 'success' : 'warning',
      title:
        names.length === 1
          ? translate('Lens added: {name}', { name: shortenMiddle(names[0]) })
          : translate('{count} lenses added', { count: names.length }),
      description: kept
        ? translate('A photo taken with it finds it by itself.')
        : translate(
            'This device could not keep it: it is here until the app is closed.',
          ),
    });
  }
  return added;
}

/** Asks for lens profile files, and adds what is in them. */
export const pickLensFiles = async () =>
  openLensFiles(await pickFiles({ accept: '.lcp', multiple: true }));
