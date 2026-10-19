import { placePicture } from '@photo/engine-director';
import { toast } from '@photo/ui/components/toast';

import {
  addAsset,
  layerFrame,
  type Photo,
  setAssetOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import { msg, translate } from '../../../shared/i18n';
import { shortenMiddle, stripExtension } from '../../../shared/lib/format';
import {
  isSupportedImage,
  SUPPORTED_IMAGE_TYPES,
} from '../../../shared/lib/image';
import { pickFiles } from '../../../shared/lib/pick-files';
import { photoSources } from '../../../shared/platform';

/**
 * Puts a picture file (picked, pasted or dropped) on the photo, on a layer
 * of its own: its pixels are an asset of this photo, drawn as Pixels in the
 * middle (engine-director's `placePicture`). The photo's work reads them
 * from the file again, and keeps them itself only when nothing can find the
 * file (a pasted picture). Returns the new step's id, or null when the file
 * is no picture the browser can read.
 */
export async function placePictureFile(
  photo: Photo,
  file: Blob,
  name: string,
): Promise<string | null> {
  if (!isSupportedImage(file)) {
    toast.add({
      type: 'warning',
      title: translate('Put a JPEG, PNG or WebP picture on the photo.'),
    });
    return null;
  }
  let picture: { width: number; height: number };
  try {
    const bitmap = await createImageBitmap(file);
    picture = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
  } catch {
    toast.add({
      type: 'error',
      title: translate('Couldn’t read {name}', { name: shortenMiddle(name) }),
    });
    return null;
  }
  const assetId = addAsset(file);
  if (file instanceof File) {
    setAssetOrigin(assetId, { file, part: { kind: 'whole' } });
  }
  return (
    usePhotoStore.getState().edit(photo.id, (current, others) =>
      placePicture(
        current,
        {
          assetId,
          picture,
          frame: layerFrame(current),
          name: stripExtension(name) || msg('Picture'),
        },
        others,
      ),
    ) ?? null
  );
}

/** Asks for a picture file and puts it on the photo (`placePictureFile`). */
export async function placePictureFromPicker(
  photo: Photo,
): Promise<string | null> {
  // The device's picker where picking lets it find the file again.
  const picked = await photoSources()
    .pick({ extensions: ['.jpg', '.jpeg', '.png', '.webp'], multiple: false })
    .catch(() => null);
  const [file] =
    picked ??
    (await pickFiles({
      accept: SUPPORTED_IMAGE_TYPES.join(','),
      multiple: false,
    }));
  return file ? placePictureFile(photo, file, file.name) : null;
}
