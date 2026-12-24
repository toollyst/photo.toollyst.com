import type { FloatPicture } from '../codecs/float-picture';
import { bytesOfFloats } from '../codecs/float-rows';
import { brightens, PAST_WHITE } from '../codecs/gain-map';
import {
  forgetSpill,
  forgetSpills,
  held,
  reading,
  retire,
  unspill,
} from './cache';
import { fitScale, limitOnGpu, scaledCopy } from './canvas';
import { colorsOfFile, type FileColors, floatsOfColors } from './files';
import { gainMapOf } from './gain-map-file';
import { gpuDevice } from './gpu/device';
import {
  closePicture,
  copyOfPicture,
  type Picture,
  pictureOfBitmap,
} from './gpu/picture';
import { ditheredCanvasOf, thumbnailFileOf } from './gpu/readout';
import { fitsOnGpu, pictureOfColors } from './opened';
import { shownPixels } from './pipeline';
import type { SourceInfo } from './protocol';
import { isHdr, type PhotoState, photos, replaceRuns, tick } from './state';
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
 * decodes it; its gain map put on it, when its light past white is asked
 * for), read back from the disk's scratch or decoded again when its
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

/** Whether a float file (32 bits, OpenEXR, HDR HEIF) has light past white, in its own colors. */
function hasLight({ floats }: FileColors): boolean {
  if (!floats || !(floats.linear || floats.bits === 32)) return false;
  const { data } = floats;
  for (let i = 0; i < data.length; i += 4) {
    if (Math.max(data[i], data[i + 1], data[i + 2]) > PAST_WHITE) return true;
  }
  return false;
}

/** `front` with its file's gain map put on, when its light is read and it has one: then an HDR photo's. `front` is closed for it. */
async function withGains(
  photo: PhotoState,
  device: GPUDevice,
  front: Picture,
): Promise<Picture> {
  if (!photo.readsLight) return front;
  try {
    const map = await gainMapOf(photo.blob);
    if (!map || !brightens(map.numbers)) return front;
    const made = await map.on(device, front);
    closePicture(device, front);
    photo.sourceHdr = true;
    return made;
  } catch {
    // A gain map that can't be decoded: the front picture, as other viewers show it.
    return front;
  }
}

async function decode(photo: PhotoState): Promise<Surface> {
  const device = await gpuDevice();
  const result = photo.from ? await resultOf(photo.from) : null;
  if (result) return result;
  // Made from a photo that is gone since: its file is a finished one.
  if (photo.from) photo.sourceHdr = false;
  const colors = await colorsOfFile(photo.blob);
  if (colors && fitsOnGpu(device, colors)) {
    const front = pictureOfColors(device, colors);
    if (photo.readsLight && hasLight(colors)) {
      photo.sourceHdr = true;
      return surfaceOf(device, front);
    }
    return surfaceOf(device, await withGains(photo, device, front));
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
    const front = pictureOfBitmap(device, shown);
    // One made smaller for this device becomes an 8-bit file.
    return surfaceOf(
      device,
      scale < 1 || floats ? front : await withGains(photo, device, front),
    );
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
  /** Read the light past white its file has. */
  hdr?: boolean,
): Promise<SourceInfo> {
  const previous = photos.get(photoId);
  if (previous) drop(previous);
  const read = from ? photos.get(from) : undefined;
  const own = bits ?? read?.sourceBits;
  const photo: PhotoState = {
    blob,
    sourceType: blob.type,
    ...(own && own > 8 ? { sourceBits: own } : {}),
    // One made from a finished HDR photo is one.
    ...(read && isHdr(read) ? { sourceHdr: true } : {}),
    ...(hdr ? { readsLight: true } : {}),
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
        thumb: await thumbnailFileOf(device, picture, undefined, isHdr(photo)),
        original: photo.original,
        file: file ?? undefined,
        ...(photo.sourceHdr ? { hdr: true as const } : {}),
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
