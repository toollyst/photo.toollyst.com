import { type DeepFile, deepFileOf, encodeDeepFile } from '../codecs/deep-file';
import type { FloatRows } from '../codecs/float-bands';
import { floatsOfBytes } from '../codecs/float-picture';
import { encodeGif } from '../codecs/gif';
import { spaceProfile, withIcc } from '../codecs/icc-embed';
import { encodePng8 } from '../codecs/png8';
import { encodeTiff } from '../codecs/tiff';
import type { RgbSpaceId } from '../color/profiles';
import type { OutputSettings, Size } from '../core/types';
import { outputBitsOf, outputTypeOf } from '../layers/encode/spec';
import { canvasOfLevels, createCanvas } from './canvas';
import { scaledSize, thumbnailSizeOf } from './copy-sizes';
import { deflateOnFiles, filesDeflater } from './files';
import { mattedPicture, scaledPicture } from './gpu/copies';
import { closePicture, floatsOf, type Picture } from './gpu/picture';
import { ditheredLevelsOf } from './gpu/readout';

const LOSSY = ['image/jpeg', 'image/webp', 'image/avif'];
const SEARCH_STEPS = 7;
const SHRINK_ATTEMPTS = 6;
/** Lowest JPEG/WebP quality used while shrinking the pixel size is still possible. */
const QUALITY_FLOOR = 70;
/** Target-size shrinking never goes below this many pixels on the short side. */
const MIN_SIDE = 64;

const LABELS: Record<string, string> = {
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
  'image/avif': 'AVIF',
  'image/tiff': 'TIFF',
  'image/x-exr': 'OpenEXR',
  'image/gif': 'GIF',
};

export { DEFAULT_OUTPUT } from '../layers/encode/spec';

export type Encoded = {
  blob: Blob;
  width: number;
  height: number;
  note?: string;
};

/**
 * A picture ready to be written as a file at one size: its floats, read a
 * band of rows at a time as a 16- or 32-bit file takes them (`deep`), or
 * its straight RGBA levels (what our 8-bit writers take) and a canvas of
 * it (what the browser encodes). The 8-bit engine's bitmap drawn on a
 * canvas (`bitmapFrame`), or the GPU engine's picture (`pictureFrame`). It
 * may be written many times (a size limit) until `close`, which lets go of
 * what the bands are read from: whoever asked for it closes it once, also
 * when writing fails.
 */
type Frame = Size & { close(): void } & (
    | { deep: FloatRows }
    | {
        deep?: undefined;
        levels(): Uint8ClampedArray<ArrayBuffer>;
        canvas(): OffscreenCanvas;
      }
  );

/** The bitmap drawn at `scale`, over `matte` for a JPEG. */
function bitmapFrame(
  bitmap: ImageBitmap,
  scale: number,
  type: string,
  matte: string,
  deep: boolean,
): Frame {
  const [canvas, context] = createCanvas(
    bitmap.width * scale,
    bitmap.height * scale,
  );
  if (type === 'image/jpeg') {
    context.fillStyle = matte;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const { width, height } = canvas;
  const size = { width, height, close: () => {} };
  const levels = (top = 0, rows = height) =>
    context.getImageData(0, top, width, rows).data;
  if (deep) {
    // The 8-bit engine's bytes / 255 until the 32-bit engine hands its
    // floats over.
    const rows = (top: number, count: number) =>
      floatsOfBytes(levels(top, count));
    return { ...size, deep: { width, height, rows } };
  }
  return { ...size, levels: () => levels(), canvas: () => canvas };
}

/**
 * The picture at `scale` (each pixel the exact mean of what it covers,
 * `scaledPicture`), over `matte` for a JPEG (blended in floats): dithered
 * to 8 bits on the GPU and read back once, or its floats for a `deep`
 * file, read as the file is written.
 */
async function pictureFrame(
  device: GPUDevice,
  picture: Picture,
  scale: number,
  type: string,
  matte: string,
  deep: boolean,
): Promise<Frame> {
  const scaled =
    scale < 1
      ? scaledPicture(device, picture, scaledSize(picture, scale))
      : picture;
  const drawn =
    type === 'image/jpeg' ? mattedPicture(device, scaled, matte) : scaled;
  const { width, height } = drawn;
  const close = () => {
    if (drawn !== picture) closePicture(device, drawn);
    if (scaled !== picture && scaled !== drawn) closePicture(device, scaled);
  };
  if (deep) {
    const rows = (top: number, count: number) =>
      floatsOf(device, drawn, { x: 0, y: top, width, height: count });
    return { width, height, close, deep: { width, height, rows } };
  }
  try {
    const levels = await ditheredLevelsOf(device, drawn);
    let canvas: OffscreenCanvas | null = null;
    return {
      width,
      height,
      close: () => {},
      levels: () => levels,
      canvas: () => {
        canvas ??= canvasOfLevels(new ImageData(levels, width, height));
        return canvas;
      },
    };
  } finally {
    close();
  }
}

/**
 * How a file is made past its type: a palette file's (GIF, PNG-8) colors
 * and dithering, and the space its numbers are in.
 */
type Making = Pick<OutputSettings, 'png8' | 'colors' | 'dither' | 'profile'>;

/** A file's bytes with the profile of the space its numbers are in, where its type carries one. */
async function tagged(blob: Blob, space: RgbSpaceId): Promise<Blob> {
  const own = spaceProfile(space);
  if (!own || (blob.type !== 'image/jpeg' && blob.type !== 'image/png')) {
    return blob;
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return new Blob([withIcc(bytes, blob.type, own.icc, own.name)], {
    type: blob.type,
  });
}

/** Said of a TIFF past what a classic one holds. */
export const BIG_TIFF_NOTE =
  'The file is over 4 GB, so it is saved as a BigTIFF: older programs, and this app for now, may not open it.';

/**
 * The frame as a file: TIFF, GIF, PNG-8 and the 16- and 32-bit files
 * (`deep`) by our own writers, the rest as the browser encodes them; the
 * profile of the space its numbers are in embedded where it is written
 * (so a size limit counts it too).
 */
async function fileOf(
  frame: Frame,
  type: string,
  quality: number,
  making: Making = {},
  deep: DeepFile | null = null,
): Promise<Encoded> {
  const { width, height } = frame;
  if (deep && frame.deep) {
    const space = (making.profile ?? 'srgb') as RgbSpaceId;
    // Deflated by the file workers, strips at once.
    const made = await encodeDeepFile(frame.deep, deep, filesDeflater, space);
    return {
      blob: made.blob,
      width,
      height,
      ...(made.bigTiff ? { note: BIG_TIFF_NOTE } : {}),
    };
  }
  if (frame.deep) throw new Error('A deep picture makes only a deep file.');
  return {
    blob: await levelsBlob(frame, type, quality, making),
    width,
    height,
  };
}

/** `fileOf` for the 8-bit files. */
async function levelsBlob(
  frame: Extract<Frame, { deep?: undefined }>,
  type: string,
  quality: number,
  making: Making,
): Promise<Blob> {
  const space = (making.profile ?? 'srgb') as RgbSpaceId;
  if (
    type === 'image/tiff' ||
    type === 'image/gif' ||
    (type === 'image/png' && making.png8)
  ) {
    const { width, height } = frame;
    const data = frame.levels();
    const palette = {
      colors: making.colors ?? 256,
      dither: making.dither ?? false,
    };
    const file =
      type === 'image/tiff'
        ? encodeTiff({ data, width, height }, 72, spaceProfile(space)?.icc)
        : type === 'image/gif'
          ? encodeGif([{ data, width, height, delay: 0 }], {
              loop: 0,
              ...palette,
            })
          : // The rows' one stream, deflated by a file worker.
            await encodePng8({ data, width, height }, palette, deflateOnFiles);
    return tagged(new Blob([file as BlobPart], { type }), space);
  }
  return tagged(
    await frame.canvas().convertToBlob({ type, quality: quality / 100 }),
    space,
  );
}

const kb = (bytes: number) => `${Math.ceil(bytes / 1000)} KB`;

/** Encodes with a fixed quality, or searches for the best quality under a target size. */
export function encodeBitmap(
  bitmap: ImageBitmap,
  settings: OutputSettings,
  sourceType: string,
): Promise<Encoded> {
  return encodeFrames(
    bitmap,
    async (scale, type, deep) =>
      bitmapFrame(bitmap, scale, type, settings.matte, deep),
    settings,
    sourceType,
  );
}

/**
 * `encodeBitmap` for the GPU engine's picture: the same files, notes and
 * size search, the picture read back as each file takes it (dithered on
 * the GPU to 8 bits, else its floats for a 16- or 32-bit file, so a deep
 * file holds the picture's own values), a JPEG's matte blended in floats
 * first, smaller copies made on the GPU (`scaledPicture`). `picture` is
 * left to the caller.
 */
export function encodePicture(
  device: GPUDevice,
  picture: Picture,
  settings: OutputSettings,
  sourceType: string,
  /** The bits a sample of the file the photo came from: what Auto writes. */
  sourceBits?: number,
): Promise<Encoded> {
  return encodeFrames(
    picture,
    (scale, type, deep) =>
      pictureFrame(device, picture, scale, type, settings.matte, deep),
    settings,
    sourceType,
    sourceBits,
  );
}

/** A picture's frame at `scale`, for a file of `type` (`deep`: 16 or 32 bits). */
type FrameAt = (scale: number, type: string, deep: boolean) => Promise<Frame>;

/** The file the settings ask for from `size`'s frames, with a note where it isn't quite that. */
async function encodeFrames(
  size: Size,
  frameAt: FrameAt,
  settings: OutputSettings,
  sourceType: string,
  sourceBits?: number,
): Promise<Encoded> {
  const type = outputTypeOf(settings.format, sourceType);
  const { bits, cut } = outputBitsOf(
    type,
    settings.depth,
    settings.png8,
    sourceBits,
  );
  const result = await encodeAs(
    size,
    frameAt,
    settings,
    type,
    deepFileOf(type, bits),
  );
  if (result.blob.type !== type) {
    result.note = `This browser can’t save ${LABELS[type] ?? type}, so the output is ${LABELS[result.blob.type] ?? result.blob.type}.`;
  } else if (cut) {
    // More bits than the file holds (PNG 16, PNG-8 and the others 8): said,
    // never cut in silence, also where the depth isn't offered.
    const name =
      type === 'image/png' && settings.png8 ? 'PNG-8' : (LABELS[type] ?? type);
    result.note = `${name} holds at most ${bits} bits a sample, so the output is ${bits}-bit.`;
  }
  return result;
}

/** Highest quality in [lo, hi] whose file fits `target`, or null if even `lo` doesn't. */
async function bestQuality(
  at: (quality: number) => Promise<Encoded>,
  target: number,
  lo: number,
  hi: number,
): Promise<Encoded | null> {
  const floor = await at(lo);
  if (floor.blob.size > target) return null;
  let best = floor;
  let low = lo;
  let high = hi;
  for (let i = 0; i < SEARCH_STEPS && high - low > 1; i++) {
    const mid = Math.round((low + high) / 2);
    const candidate = await at(mid);
    if (candidate.blob.size <= target) {
      best = candidate;
      low = mid;
    } else {
      high = mid;
    }
  }
  return best;
}

/**
 * Encodes at a fixed quality, or fits a target size. For a target, quality
 * never drops below QUALITY_FLOOR while the pixel size can still shrink:
 * "under 100 KB" should look good, not keep every pixel at any cost.
 */
async function encodeAs(
  size: Size,
  frameAt: FrameAt,
  settings: OutputSettings,
  type: string,
  deep: DeepFile | null,
): Promise<Encoded> {
  // Decimal KB: fits forms and file browsers that count either way.
  const target = settings.targetKB * 1000;
  if (!target) {
    return withFrame(await frameAt(1, type, Boolean(deep)), (frame) =>
      fileOf(frame, type, settings.quality, settings, deep),
    );
  }

  const lossy = LOSSY.includes(type);
  const floor = lossy ? QUALITY_FLOOR : 100;
  const minScale = Math.min(1, MIN_SIDE / Math.min(size.width, size.height));
  let scale = 1;
  for (let attempt = 0; ; attempt++) {
    const last = attempt === SHRINK_ATTEMPTS - 1;
    const made = await withFrame(
      await frameAt(scale, type, Boolean(deep)),
      async (frame): Promise<Encoded | number> => {
        const at = (quality: number) =>
          fileOf(frame, type, quality, settings, deep);
        const good = await bestQuality(at, target, floor, 100);
        if (good) {
          return scale < 1
            ? noted(
                good,
                `Shrunk to ${good.width}×${good.height} to fit ${kb(target)}.`,
              )
            : good;
        }
        if (last || !settings.shrink || scale <= minScale) {
          return smallestOf(at, target, floor, lossy);
        }
        // File size grows with pixel area, so shrink both sides by the square
        // root of how far off the floor quality is.
        const atFloor = await at(floor);
        return Math.max(
          minScale,
          scale * Math.sqrt(target / atFloor.blob.size) * 0.95,
        );
      },
    );
    if (typeof made !== 'number') return made;
    scale = made;
  }
}

/** Runs `use` on the frame, then lets go of it, whatever came of it. */
async function withFrame<T>(
  frame: Frame,
  use: (frame: Frame) => Promise<T>,
): Promise<T> {
  try {
    return await use(frame);
  } finally {
    frame.close();
  }
}

/** The file saying `note`, then what it said already. */
const noted = (file: Encoded, note: string): Encoded => ({
  ...file,
  note: file.note ? `${note} ${file.note}` : note,
});

/** Shrinking can't (or may not) go further: a lower quality instead, else the smallest there is. */
async function smallestOf(
  at: (quality: number) => Promise<Encoded>,
  target: number,
  floor: number,
  lossy: boolean,
): Promise<Encoded> {
  if (lossy) {
    const low = await bestQuality(at, target, 2, floor);
    if (low) {
      return noted(
        low,
        `Saved at low quality to fit ${kb(target)}. Allow shrinking for a cleaner result.`,
      );
    }
  }
  const smallest = await at(lossy ? 2 : 100);
  return noted(
    smallest,
    `Couldn’t get under ${kb(target)}. The smallest is ${kb(smallest.blob.size)}.`,
  );
}

/** A small PNG preview. `matte` fills behind transparency, as a JPEG output would. */
export async function thumbnailOf(
  bitmap: ImageBitmap,
  matte?: string,
): Promise<Blob> {
  const { width, height } = thumbnailSizeOf(bitmap);
  const [canvas, context] = createCanvas(width, height);
  if (matte) {
    context.fillStyle = matte;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: 'image/png' });
}
