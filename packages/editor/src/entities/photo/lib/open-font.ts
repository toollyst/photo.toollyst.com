import { addFontFile } from '@photo/doc';
import { readFontFile } from '@photo/engine';

import { stripExtension } from '../../../shared/lib/format';
import { addAsset, forgetAssets, setAssetOrigin } from '../model/assets';
import { usePhotoStore } from '../model/store';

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
