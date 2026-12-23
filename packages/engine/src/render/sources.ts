import type { FloatPicture } from '../codecs/float-picture';
import { bytesOfFloats } from '../codecs/float-rows';
import {
  forgetSpill,
  forgetSpills,
  held,
  reading,
  retire,
  unspill,
} from './cache';
import { fitScale, limitOnGpu, scaledCopy } from './canvas';
import { colorsOfFile, floatsOfColors } from './files';
import { gpuDevice } from './gpu/device';
import { copyOfPicture, pictureOfBitmap } from './gpu/picture';
import { ditheredCanvasOf, thumbnailFileOf } from './gpu/readout';
import { fitsOnGpu, pictureOfColors } from './opened';
import { shownPixels } from './pipeline';
import type { SourceInfo } from './protocol';
import { type PhotoState, photos, replaceRuns, tick } from './state';
import {
  isGone,
  onDevice,
  pictureOf,
  type Surface,
  surfaceOf,
} from './surface';

/*
 * Worker only. Each photo's file: decoded onto the GPU when it opens (at
 * its own depth when the engine reads it: a 16-bit PNG, a TIFF, an
 * OpenEXR, a Photoshop file, a CMYK TIFF's ink, in the working space on
 * the GPU: `render/opened.ts`; else as the platform
 * decodes it), read back from the disk's scratch or decoded again when its
 * pixels were let go, and what other photos read of it.
 */

/** Floats as a bitmap, in 8 bits (a deep file too large for this device, scaled down as an 8-bit one is). */
function bitmapOfFloats(picture: FloatPicture): Promise<ImageBitmap> {
  const { width, height, data } = picture;
  return createImageBitmap(new ImageData(bytesOfFloats(data), width, height), {
    premultiplyAlpha: 'none',
  });
}

/** Another photo's last result, copied as the engine has it; null when that photo is gone. */
async function resultOf(from: string): Promise<Surface | null> {
  const other = photos.get(from);
  if (!other) return null;
  // After its run in progress: its latest result.
  await other.queue;
  const shown = await shownPixels(from);
  if (!shown) return null;
  const device = await gpuDevice();
  onDevice(shown, device);
  return reading([shown], async () =>
    surfaceOf(device, copyOfPicture(device, pictureOf(shown))),
  );
}

async function decode(photo: PhotoState): Promise<Surface> {
  const device = await gpuDevice();
  const result = photo.from ? await resultOf(photo.from) : null;
  if (result) return result;
  const colors = await colorsOfFile(photo.blob);
  if (colors && fitsOnGpu(device, colors)) {
    return surfaceOf(device, pictureOfColors(device, colors));
  }
  const floats = colors ? await floatsOfColors(colors) : null;
  const full = floats
    ? await bitmapOfFloats(floats)
    : await createImageBitmap(photo.blob, { premultiplyAlpha: 'none' });
  // The GPU holds the photo at once: its side is a limit as the canvas's is.
  const limit = limitOnGpu(device.limits.maxTextureDimension2D);
  const scale = fitScale(full.width, full.height, limit);
  let shown = full;
  if (scale < 1) {
    photo.original = { width: full.width, height: full.height };
    shown = scaledCopy(
      full,
      Math.max(1, Math.floor(full.width * scale)),
      Math.max(1, Math.floor(full.height * scale)),
    );
    full.close();
  }
  try {
    return surfaceOf(device, pictureOfBitmap(device, shown));
  } finally {
    shown.close();
  }
}

/** The source read back from the disk's scratch, else decoded again. */
async function restore(photo: PhotoState): Promise<Surface> {
  const kept = photo.sourceSpill ? await unspill(photo.sourceSpill) : null;
  if (kept) return kept;
  forgetSpill(photo.sourceSpill);
  photo.sourceSpill = null;
  return decode(photo);
}

/**
 * The decoded source, read back or decoded again if it was let go, or went
 * with its device: one lost while it was being decoded or read back is
 * kept after the photos let go of theirs (`forgetLost`).
 */
export function sourceOf(photo: PhotoState): Promise<Surface> {
  const { source } = photo;
  if (source && !isGone(source)) return Promise.resolve(source);
  photo.decoding ??= restore(photo).then(
    (surface) => {
      photo.decoding = null;
      if (photo.dropped) {
        retire([surface]);
        throw new Error('This photo is not open.');
      }
      if (photo.source) retire([photo.source]);
      photo.source = surface;
      photo.size = { width: surface.width, height: surface.height };
      return surface;
    },
    (error: unknown) => {
      photo.decoding = null;
      throw error;
    },
  );
  return photo.decoding;
}

/** Starts decoding the file, and resolves with the size and thumbnail the main thread shows. */
export function openPhoto(
  photoId: string,
  blob: Blob,
  bits?: number,
  from?: string,
): Promise<SourceInfo> {
  const previous = photos.get(photoId);
  if (previous) drop(previous);
  const own = bits ?? (from ? photos.get(from)?.sourceBits : undefined);
  const photo: PhotoState = {
    blob,
    sourceType: blob.type,
    ...(own && own > 8 ? { sourceBits: own } : {}),
    ...(from ? { from } : {}),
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
  return sourceOf(photo).then(async (surface) =>
    reading([surface], async () => {
      const device = await gpuDevice();
      const picture = pictureOf(surface);
      const file = photo.original
        ? await shrunkFile(device, surface, blob.type)
        : null;
      if (file && !photo.dropped) {
        photo.blob = file;
        photo.sourceType = file.type;
        // A file made smaller for this device is a new 8-bit one.
        photo.sourceBits = undefined;
      }
      return {
        width: surface.width,
        height: surface.height,
        thumb: await thumbnailFileOf(device, picture),
        original: photo.original,
        file: file ?? undefined,
      };
    }),
  );
}

/**
 * A photo too large for this device becomes a file of the size it is edited
 * at, as photo apps do on phones: its output, history and later decodes all
 * match what the page shows, and the original is never decoded again.
 */
async function shrunkFile(
  device: GPUDevice,
  surface: Surface,
  type: string,
): Promise<Blob> {
  const { canvas } = await ditheredCanvasOf(device, pictureOf(surface));
  const lossless = type === 'image/png' || type === 'image/webp';
  return canvas.convertToBlob({
    type: lossless ? type : 'image/jpeg',
    quality: 0.92,
  });
}

export function drop(photo: PhotoState) {
  photo.dropped = true;
  photo.revision = -1;
  const surfaces = held(photo);
  // Its pixels on the disk's scratch go with it.
  forgetSpills(photo);
  photo.source = null;
  photo.proxy = null;
  photo.steps.clear();
  photo.previews.clear();
  photo.final = null;
  photo.wake?.();
  replaceRuns(photo);
  retire([...surfaces]);
}

/** Identifies what another photo shows (`shownPixels`), so steps that read it rerun when it changes. */
export const photoChain = (photoId: string): string => {
  const photo = photos.get(photoId);
  if (!photo) return `missing:${photoId}`;
  return photo.final?.chain ?? `source:${photoId}`;
};
