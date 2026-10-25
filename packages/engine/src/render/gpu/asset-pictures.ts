import { assetPixels } from '../assets';
import { assets } from '../state';
import { foundOnDevice, keepOnDevice } from './asset-tables';
import {
  bitmapOf,
  closePicture,
  type Picture,
  pictureBytes,
  pictureOfBitmap,
} from './picture';

/*
 * Worker only. An asset's pixels as a GPU picture (`GpuContext.asset`):
 * up once per device and kept beside the asset's tables, under the same
 * memory budget, let go when the asset changes or the device is lost
 * (`asset-tables.ts`). Whoever asks only reads it, right away, before
 * another await: a short budget may let it go meanwhile. Until P7 the
 * pixels come from the 8-bit decode (`assetPixels`); then the float TIFF's
 * floats go up as they are (`pictureOfFloats`).
 */

/** What a picture made from an asset is kept by, after its id. */
const PICTURE = '\u0000picture';

/** The asset's pixels on `device`; null when the worker holds no asset by that id. */
export async function assetPicture(
  device: GPUDevice,
  assetId: string,
): Promise<Picture | null> {
  const key = assetId + PICTURE;
  const known = foundOnDevice(device, key) as Picture | undefined;
  if (known) return known;
  const bitmap = await assetPixels(assetId);
  if (!bitmap) return null;
  // Another run may have put it up while this one decoded it.
  const meanwhile = foundOnDevice(device, key) as Picture | undefined;
  if (meanwhile) return meanwhile;
  const picture = pictureOfBitmap(device, bitmap);
  // The asset went while it was decoded: this run's, then let go.
  if (!assets.has(assetId)) {
    setTimeout(() => closePicture(device, picture), 0);
    return picture;
  }
  return keepOnDevice(device, key, picture, pictureBytes(picture), () =>
    closePicture(device, picture),
  );
}

/** `GpuContext.asset` on `device`: the assets the worker holds, as pictures. */
export const assetPictures =
  (device: GPUDevice) =>
  (assetId: string): Promise<Picture | null> =>
    assetPicture(device, assetId);

/**
 * Assets as 8-bit bitmaps (`brushArtOf`'s pictures, a pattern fill the
 * canvas draws), read from their GPU pictures (`asset`), and let go
 * together once what was drawn with them is done (`close`).
 */
export function assetBitmaps(
  device: GPUDevice,
  asset: ((assetId: string) => Promise<Picture | null>) | undefined,
) {
  const made: ImageBitmap[] = [];
  return {
    picture: async (assetId: string): Promise<ImageBitmap | null> => {
      const picture = asset ? await asset(assetId) : null;
      if (!picture) return null;
      const bitmap = await bitmapOf(device, picture);
      made.push(bitmap);
      return bitmap;
    },
    close: () => {
      for (const bitmap of made.splice(0)) bitmap.close();
    },
  };
}
