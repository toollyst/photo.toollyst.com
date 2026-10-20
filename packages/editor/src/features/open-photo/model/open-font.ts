import { addFontFile } from '@photo/doc';
import { readFontFile } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  addAsset,
  forgetAssets,
  setAssetOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { shortenMiddle, stripExtension } from '../../../shared/lib/format';

/*
 * A font file a photo holds, as Photoshop uses any font the person has:
 * the file kept as an asset (the work refers to it, never a copy) and named
 * in the photo's library; text set in it (`a:<id>`) draws, outlines and
 * exports as with a Google font.
 */

/** A font file, by its type or its name. */
export const isFontFile = (file: { name: string; type: string }) =>
  file.type.startsWith('font/') || /\.(ttf|otf|woff2?)$/i.test(file.name);

/**
 * Holds `file` on photo `photoId`. The font's value for text (`a:<id>`)
 * and its name; throws when the browser can't draw it.
 */
export async function openFont(
  file: Blob,
  name: string,
  photoId: string,
): Promise<{ font: string; name: string }> {
  const bytes = await file.arrayBuffer();
  // A file that isn't a font is refused here, as the browser would.
  await new FontFace('toollyst-font-check', bytes.slice(0)).load();
  const fallback = stripExtension(name) || 'Font';
  const info = (await readFontFile(bytes.slice(0))) ?? {
    family: fallback,
    style: '',
    name: fallback,
  };
  const assetId = addAsset(file);
  if (file instanceof File) {
    setAssetOrigin(assetId, { file, part: { kind: 'whole' } });
  }
  const font = usePhotoStore
    .getState()
    .edit(photoId, (now) => addFontFile(now, { id: assetId, ...info }));
  if (!font) {
    forgetAssets([assetId]);
    throw new Error('The font couldn’t go on the photo.');
  }
  return { font, name: info.name };
}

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
