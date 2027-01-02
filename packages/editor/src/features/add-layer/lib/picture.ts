import {
  fillWithPattern,
  type PatternFill,
  placePicture,
  replaceContents,
} from '@photo/doc';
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
 * middle (doc's `placePicture`). The photo's work reads them
 * from the file again, and keeps them itself only when nothing can find the
 * file (a pasted picture). Returns the new step's id, or null when the file
 * is no picture the browser can read.
 */
export async function placePictureFile(
  photo: Photo,
  file: Blob,
  name: string,
): Promise<string | null> {
  const kept = await keepPicture(file, name);
  if (!kept) return null;
  return (
    usePhotoStore.getState().edit(photo.id, (current, others) =>
      placePicture(
        current,
        {
          assetId: kept.assetId,
          picture: kept.picture,
          frame: layerFrame(current),
          name: stripExtension(name) || msg('Picture'),
        },
        others,
      ),
    ) ?? null
  );
}

/**
 * Fills shapes and paths (`ids`; layers by group id fill what is on them)
 * with a picture file as their pattern, tiled as `fill` says (doc's
 * `fillWithPattern`): no layer holds it, the photo keeps it as an asset
 * read from the file again. The steps filled, or null.
 */
export async function fillWithPictureFile(
  photo: Photo,
  ids: readonly string[],
  file: Blob,
  name: string,
  fill: PatternFill = {},
): Promise<string[] | null> {
  const kept = await keepPicture(file, name);
  if (!kept) return null;
  return (
    usePhotoStore
      .getState()
      .edit(photo.id, (current) =>
        fillWithPattern(current, ids, { picture: kept.assetId }, fill),
      ) ?? null
  );
}

/**
 * Photoshop's Replace Contents (and Relink to File): the layer `id` (a
 * smart object, or Pixels) shows the picture file instead, its transform,
 * mask and style kept (doc's `replaceContents`); the photo's work reads
 * the file again. The Pixels step drawing it, or null.
 */
export async function replaceContentsWithFile(
  photo: Photo,
  id: string,
  file: Blob,
  name: string,
): Promise<string | null> {
  const kept = await keepPicture(file, name);
  if (!kept) return null;
  return (
    usePhotoStore
      .getState()
      .edit(photo.id, (current) =>
        replaceContents(current, id, kept, layerFrame(current)),
      ) ?? null
  );
}

/**
 * A picture file kept as an asset of the photos (its work reads it from
 * the file again) and its size; null, said in a toast, when it is no
 * picture the browser can read.
 */
export async function keepPicture(
  file: Blob,
  name: string,
): Promise<{
  assetId: string;
  picture: { width: number; height: number };
} | null> {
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
  return { assetId, picture };
}

/** Asks for a picture file; null when none is picked. */
export async function pickPicture(): Promise<File | null> {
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
  return file ?? null;
}

/** Asks for a picture file and puts it on the photo (`placePictureFile`). */
export async function placePictureFromPicker(
  photo: Photo,
): Promise<string | null> {
  const file = await pickPicture();
  return file ? placePictureFile(photo, file, file.name) : null;
}
