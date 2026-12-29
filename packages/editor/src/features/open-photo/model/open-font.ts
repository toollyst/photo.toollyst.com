import { toast } from '@photo/ui/components/toast';

import { openFont, usePhotoStore } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';

/** Holds font files on the photo shown, for its text. */
export async function openFontFiles(files: File[]) {
  for (const file of files) {
    const name = shortenMiddle(file.name);
    const photoId = usePhotoStore.getState().activeId;
    if (!photoId) {
      toast.add({
        type: 'info',
        title: translate('Open a photo first'),
        description: translate(
          'Then drop {name} again to set its text in that font.',
          { name },
        ),
      });
      continue;
    }
    try {
      const opened = await openFont(file, file.name, photoId);
      toast.add({
        type: 'success',
        title: translate('Added the font {name}', {
          name: shortenMiddle(opened.name),
        }),
        description: translate('This photo’s text can use the font now.'),
      });
    } catch {
      toast.add({
        type: 'error',
        title: translate("Couldn't open {name}", { name }),
        description: translate(
          'This file isn’t a font this app can draw. Try a TTF, OTF or WOFF file.',
        ),
      });
    }
  }
}
