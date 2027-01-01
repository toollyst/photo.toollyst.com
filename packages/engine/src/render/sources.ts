import { OPENED_HEAD, openedKindOf } from '../codecs/opened-file';
import type { Size } from '../core/types';
import {
  forgetSpill,
  forgetSpills,
  held,
  reading,
  retire,
  unspill,
} from './cache';
import { createCanvas, fitScale, scaledCopy } from './canvas';
import { thumbnailOf } from './encode';
import { openedFileBytes } from './files';
import { letGoOfPictures } from './models/model-pictures';
import type { SourceInfo } from './protocol';
import { type PhotoState, photos, replaceRuns, tick } from './state';

/*
 * Worker only. Each photo's file: decoded when it opens, decoded again when
 * its pixels were let go, and what other photos read of it.
 */

/**
 * A picture file as a bitmap: as the platform decodes it, else (a TIFF, an
 * OpenEXR, a Photoshop file: what a photo's output layer may save, then
 * worked on again) read by the engine at its depth into the working space.
 */
async function bitmapOfFile(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob);
  } catch (error) {
    const start = new Uint8Array(
      await blob.slice(0, OPENED_HEAD).arrayBuffer(),
    );
    if (!openedKindOf(start)) throw error;
    const { width, height, data } = await openedFileBytes(blob);
    return createImageBitmap(new ImageData(data, width, height));
  }
}

async function decode(photo: PhotoState): Promise<ImageBitmap> {
  if (photo.drawn) return photo.drawn();
  const full = await bitmapOfFile(photo.blob);
  const scale = fitScale(full.width, full.height);
  if (scale >= 1) return full;
  photo.original = { width: full.width, height: full.height };
  try {
    return scaledCopy(
      full,
      Math.max(1, Math.floor(full.width * scale)),
      Math.max(1, Math.floor(full.height * scale)),
    );
  } finally {
    full.close();
  }
}

/** The source read back from the disk's scratch, else decoded again. */
async function restore(photo: PhotoState): Promise<ImageBitmap> {
  const kept = photo.sourceSpill ? await unspill(photo.sourceSpill) : null;
  if (kept) return kept;
  forgetSpill(photo.sourceSpill);
  photo.sourceSpill = null;
  return decode(photo);
}

/** The decoded source, read back or decoded again if it was let go. */
export function sourceOf(photo: PhotoState): Promise<ImageBitmap> {
  if (photo.source) return Promise.resolve(photo.source);
  photo.decoding ??= restore(photo).then(
    (bitmap) => {
      photo.decoding = null;
      if (photo.dropped) {
        bitmap.close();
        throw new Error('This photo is not open.');
      }
      photo.source = bitmap;
      photo.size = { width: bitmap.width, height: bitmap.height };
      return bitmap;
    },
    (error: unknown) => {
      photo.decoding = null;
      throw error;
    },
  );
  return photo.decoding;
}

/** A photo's place in the worker, nothing of it read; the one there was under its id goes. */
function placeOf(photoId: string, blob: Blob): PhotoState {
  const previous = photos.get(photoId);
  if (previous) drop(previous);
  const photo: PhotoState = {
    blob,
    sourceType: blob.type,
    source: null,
    decoding: null,
    size: null,
    proxy: null,
    previews: new Map(),
    wake: null,
    revision: 0,
    jobs: [],
    chains: [],
    steps: new Map(),
    reports: new Map(),
    tell: null,
    computing: new Map(),
    previewing: new Map(),
    final: null,
    output: null,
    queue: Promise.resolve(),
    replaced: new Set(),
    used: tick(),
    dropped: false,
  };
  photos.set(photoId, photo);
  return photo;
}

/** Starts decoding the file, and resolves with the size and thumbnail the main thread shows. */
export function openPhoto(photoId: string, blob: Blob): Promise<SourceInfo> {
  const photo = placeOf(photoId, blob);
  return sourceOf(photo).then(async (bitmap) =>
    reading([bitmap], async () => {
      const file = photo.original ? await shrunkFile(bitmap, blob.type) : null;
      if (file && !photo.dropped) {
        photo.blob = file;
        photo.sourceType = file.type;
      }
      return {
        width: bitmap.width,
        height: bitmap.height,
        thumb: await thumbnailOf(bitmap),
        original: photo.original,
        file: file ?? undefined,
      };
    }),
  );
}

/**
 * Opens a photo of the pixels `draw` makes, `of` the photo they are of: a
 * file of it is of its type where nothing else is asked.
 */
export async function openDrawn(
  photoId: string,
  of: PhotoState,
  draw: () => Promise<ImageBitmap>,
): Promise<Size> {
  const photo = placeOf(photoId, of.blob);
  photo.sourceType = of.sourceType;
  photo.drawn = draw;
  const { width, height } = await sourceOf(photo);
  return { width, height };
}

/**
 * A photo too large for this device becomes a file of the size it is edited
 * at, as photo apps do on phones: its output, history and later decodes all
 * match what the page shows, and the original is never decoded again.
 */
function shrunkFile(bitmap: ImageBitmap, type: string): Promise<Blob> {
  const [canvas, context] = createCanvas(bitmap.width, bitmap.height);
  context.drawImage(bitmap, 0, 0);
  const lossless = type === 'image/png' || type === 'image/webp';
  return canvas.convertToBlob({
    type: lossless ? type : 'image/jpeg',
    quality: 0.92,
  });
}

/** What models drew of a photo stays this long after it closed: the window writes it with its work. */
const PICTURES_KEPT_MS = 60_000;

export function drop(photo: PhotoState) {
  photo.dropped = true;
  photo.revision = -1;
  const bitmaps = held(photo);
  // Its pixels on the disk's scratch go with it.
  forgetSpills(photo);
  setTimeout(() => letGoOfPictures(photo), PICTURES_KEPT_MS);
  photo.source = null;
  photo.proxy = null;
  photo.steps.clear();
  photo.previews.clear();
  photo.screen = undefined;
  photo.final = null;
  photo.wake?.();
  replaceRuns(photo);
  retire([...bitmaps]);
}

/** Identifies what another photo shows (`shownPixels`), so steps that read it rerun when it changes. */
export const photoChain = (photoId: string): string => {
  const photo = photos.get(photoId);
  if (!photo) return `missing:${photoId}`;
  return photo.final?.chain ?? `source:${photoId}`;
};
