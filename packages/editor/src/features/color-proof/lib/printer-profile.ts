import { setColorSettings } from '@photo/doc';
import { pressProfileOf } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { usePhotoStore } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';

/**
 * A printer's own profile (an .icc or .icm file, RGB or CMYK) as the
 * photo's press (Photoshop's Proof Setup › Custom): the proof, the gamut
 * warning, each color's ink and a CMYK file follow it; one undo. The file
 * is read once and kept as a small profile of our own, never copied.
 * `null` takes it away, back to the Custom CMYK press. Whether it was set;
 * a file that is no such profile says so.
 */
export async function setPrinterProfile(
  photoId: string,
  file: Blob | null,
): Promise<boolean> {
  try {
    const press = file
      ? pressProfileOf(new Uint8Array(await file.arrayBuffer()))
      : null;
    return (
      usePhotoStore
        .getState()
        .edit(photoId, (photo) => setColorSettings(photo, { press })) !==
      undefined
    );
  } catch (error) {
    toast.add({
      type: 'error',
      title: translate('Couldn’t use the printer profile'),
      // The engine's sentence, said in the page's language.
      description:
        error instanceof Error ? translate(error.message) : undefined,
      timeout: 6000,
    });
    return false;
  }
}
