import { isFloatTiff, rgbaBytesOf } from '../codecs/float-tiff';
import { retire, scheduleSweep } from './cache';
import { readPixelFile } from './files';
import { forgetAssetTable } from './gpu/asset-tables';
import { assets, tick } from './state';

/*
 * Worker only. Assets: pixels kept apart from the steps, by id, shared by
 * every photo. The file stays; the decoded pixels are let go like the steps'.
 * The pixels the app makes are float TIFFs (`codecs/float-tiff.ts`, RT-129):
 * read back to their floats by the file workers (`files.ts`, RT-140),
 * then rounded to bytes for the 8-bit engine until the GPU engine takes
 * the floats themselves (P7); a mask's one sample is its alpha. Other
 * pictures (a
 * photo the person placed, a Photoshop file's layers) the platform decodes.
 */

/** An asset's file as a bitmap: a float TIFF through its floats, any other picture as the platform decodes it. */
async function bitmapOf(blob: Blob): Promise<ImageBitmap> {
  if (!(await isFloatTiff(blob))) return createImageBitmap(blob);
  const pixels = await readPixelFile(blob);
  // A mask's one sample is the alpha it was drawn with, over black.
  return createImageBitmap(
    new ImageData(rgbaBytesOf(pixels), pixels.width, pixels.height),
  );
}

/** An asset's pixels, decoded again if they were let go; null when unknown. */
export function assetPixels(assetId: string): Promise<ImageBitmap | null> {
  const asset = assets.get(assetId);
  if (!asset) return Promise.resolve(null);
  asset.used = tick();
  if (asset.bitmap) return Promise.resolve(asset.bitmap);
  asset.decoding ??= bitmapOf(asset.blob).then(
    (bitmap) => {
      asset.decoding = null;
      if (assets.get(assetId) !== asset) {
        retire([bitmap]);
        throw new Error('These pixels are gone.');
      }
      asset.bitmap = bitmap;
      scheduleSweep();
      return bitmap;
    },
    (error: unknown) => {
      asset.decoding = null;
      throw error;
    },
  );
  return asset.decoding;
}

/** An asset's file as bytes (a file not a picture: RAW data, a font), or null when unknown. */
export async function assetBytes(assetId: string): Promise<ArrayBuffer | null> {
  const asset = assets.get(assetId);
  if (!asset) return null;
  asset.used = tick();
  return asset.blob.arrayBuffer();
}

export function setAsset(assetId: string, blob: Blob | null) {
  const previous = assets.get(assetId);
  if (previous?.blob === blob) return;
  if (previous) {
    assets.delete(assetId);
    retire([previous.bitmap]);
    forgetAssetTable(assetId);
  }
  if (blob) {
    assets.set(assetId, { blob, bitmap: null, decoding: null, used: tick() });
  }
}
