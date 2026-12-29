import { isFloatTiff, rgbaBytesOf } from '../codecs/float-tiff';
import { retire, scheduleSweep } from './cache';
import { createCanvas } from './canvas';
import { bring } from './elsewhere';
import { type PixelBand, readPixelFile, readPixelFileBands } from './files';
import { forgetAssetTable } from './gpu/asset-tables';
import {
  closePicture,
  newPicture,
  type Picture,
  pictureOfBitmap,
} from './gpu/picture';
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

/**
 * An asset's file on the GPU, as the GPU engine takes it in (P7): a float
 * TIFF's floats every bit as written, put up a band at a time as the file
 * workers read them (a mask's one sample as its alpha over black, as
 * `rgbaBytesOf` makes it), any other picture as the platform decodes it.
 * A new picture.
 */
export async function pictureOfAssetFile(
  device: GPUDevice,
  blob: Blob,
): Promise<Picture> {
  if (!(await isFloatTiff(blob))) {
    const bitmap = await createImageBitmap(blob);
    try {
      return pictureOfBitmap(device, bitmap);
    } finally {
      bitmap.close();
    }
  }
  let made: Picture | undefined;
  try {
    return await readPixelFileBands(blob, ({ width, height, samples }) => {
      const picture = newPicture(device, width, height);
      made = picture;
      const band: PixelBand = (floats, top, rows) => {
        let rgba = floats;
        if (samples === 1) {
          rgba = new Float32Array(floats.length * 4);
          for (let p = 0; p < floats.length; p++) rgba[p * 4 + 3] = floats[p];
        }
        device.queue.writeTexture(
          { texture: picture.texture, origin: [0, top] },
          rgba,
          { bytesPerRow: width * 16, rowsPerImage: rows },
          [width, rows],
        );
      };
      return [picture, band];
    });
  } catch (error) {
    if (made) closePicture(device, made);
    throw error;
  }
}

/**
 * An asset's pixels on the GPU, decoded from its file each time
 * (`pictureOfAssetFile`); null when unknown. A new picture.
 */
export async function assetPicture(
  device: GPUDevice,
  assetId: string,
): Promise<Picture | null> {
  const asset = await assetHere(assetId);
  if (!asset) return null;
  asset.used = tick();
  return pictureOfAssetFile(device, asset.blob);
}

/** An asset, brought from where the photo keeps it when it wasn't given (`elsewhere.ts`). */
async function assetHere(assetId: string) {
  if (!assets.has(assetId)) await bring('asset', assetId);
  return assets.get(assetId);
}

/** An asset's file, wherever it is; null when unknown. */
export const assetFile = async (assetId: string): Promise<Blob | null> =>
  (await assetHere(assetId))?.blob ?? null;

/** Whether the worker has an asset's file. */
export const isAssetHere = (assetId: string) => assets.has(assetId);

/**
 * Masks drawn just now, by number: each one's file goes to the window,
 * which keeps it as an asset and sends it back by name. Its pixels stay
 * here for that, so they aren't read out of the file they were just
 * written to. The newest two: the rest are read, as any file is.
 */
const drawn = new Map<number, ImageBitmap>();
const DRAWN = 2;
let drawnCount = 0;

/** Keeps a mask's pixels, as its file is read (its alpha over black), until that is back as an asset; the number to say with it. */
export function holdDrawn(mask: OffscreenCanvas): number {
  const { width, height } = mask;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(mask, 0, 0);
  context.globalCompositeOperation = 'source-in';
  context.fillStyle = '#000';
  context.fillRect(0, 0, width, height);
  return holdPicture(canvas.transferToImageBitmap());
}

/** The same for one that is black where it is already, and nobody else's. */
export function holdPicture(bitmap: ImageBitmap): number {
  drawnCount += 1;
  drawn.set(drawnCount, bitmap);
  for (const [number, old] of drawn) {
    if (drawn.size <= DRAWN) break;
    drawn.delete(number);
    retire([old]);
  }
  return drawnCount;
}

function takeDrawn(number: number | undefined): ImageBitmap | null {
  const bitmap = number === undefined ? undefined : drawn.get(number);
  if (number !== undefined) drawn.delete(number);
  return bitmap ?? null;
}

/** An asset's pixels, decoded again if they were let go; null when unknown. */
export function assetPixels(assetId: string): Promise<ImageBitmap | null> {
  const asset = assets.get(assetId);
  if (!asset) {
    const coming = bring('asset', assetId);
    return coming
      ? coming.then(() => (assets.has(assetId) ? assetPixels(assetId) : null))
      : Promise.resolve(null);
  }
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
  const asset = await assetHere(assetId);
  if (!asset) return null;
  asset.used = tick();
  return asset.blob.arrayBuffer();
}

/** An asset's file, or null once nothing uses it; `held`: the number its pixels are kept by (`holdDrawn`). */
export function setAsset(assetId: string, blob: Blob | null, held?: number) {
  const previous = assets.get(assetId);
  if (previous?.blob === blob) return;
  const bitmap = takeDrawn(held);
  if (previous) {
    assets.delete(assetId);
    retire([previous.bitmap]);
    forgetAssetTable(assetId);
  }
  if (blob) {
    assets.set(assetId, { blob, bitmap, decoding: null, used: tick() });
  }
}
