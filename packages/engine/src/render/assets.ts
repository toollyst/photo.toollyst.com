import { retire, scheduleSweep } from './cache';
import { forgetAssetTable } from './gpu/asset-tables';
import { assets, tick } from './state';

/*
 * Worker only. Assets: pixels kept apart from the steps, by id, shared by
 * every photo. The file stays; the decoded pixels are let go like the steps'.
 */

/** An asset's pixels, decoded again if they were let go; null when unknown. */
export function assetPixels(assetId: string): Promise<ImageBitmap | null> {
  const asset = assets.get(assetId);
  if (!asset) return Promise.resolve(null);
  asset.used = tick();
  if (asset.bitmap) return Promise.resolve(asset.bitmap);
  asset.decoding ??= createImageBitmap(asset.blob).then(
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
