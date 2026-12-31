import { avifHeadLength, avifSaying } from '../codecs/avif-file';
import { type DeepFile, deepFileOf, encodeDeepFile } from '../codecs/deep-file';
import { dither8 } from '../codecs/dither';
import { type FloatPicture, floatsOfBytes } from '../codecs/float-picture';
import { encodeGif } from '../codecs/gif';
import { spaceProfile, withIcc } from '../codecs/icc-embed';
import { encodePng8 } from '../codecs/png8';
import { encodeTiff } from '../codecs/tiff';
import type { RgbSpaceId } from '../color/profiles';
import type { OutputSettings, Size } from '../core/types';
import { outputBitsOf, outputTypeOf } from '../layers/encode/spec';
import { canvasOfLevels, createCanvas } from './canvas';
import { avifOnFiles, deflateOnFiles } from './files';
import { mattedPicture, scaledPicture } from './gpu/copies';
import { closePicture, type Picture } from './gpu/picture';
import { ditheredLevelsOf, floatPictureOf } from './gpu/readout';
import { scaledSize, thumbnailSizeOf } from './screen/copy-sizes';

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
 * A picture ready to be written as a file at one size: its straight RGBA
 * levels (what our 8-bit writers take), its floats (what a 16- or 32-bit
 * file takes) and a canvas of it (what the browser encodes). The 8-bit
 * engine's bitmap drawn on a canvas (`bitmapFrame`), or the GPU engine's
 * picture read back once (`pictureFrame`).
 */
type Frame = Size & {
  levels(): Uint8ClampedArray<ArrayBuffer>;
  floats(): FloatPicture;
  canvas(): OffscreenCanvas;
};

/** The bitmap drawn at `scale`, over `matte` for a JPEG. */
function bitmapFrame(
  bitmap: ImageBitmap,
  scale: number,
  type: string,
  matte: string,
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
  const levels = () => context.getImageData(0, 0, width, height).data;
  return {
    width,
    height,
    levels,
    // The 8-bit engine's bytes / 255 until the 32-bit engine hands its
    // floats over.
    floats: () => ({ width, height, data: floatsOfBytes(levels()) }),
    canvas: () => canvas,
  };
}

/**
 * The picture at `scale` (each pixel the exact mean of what it covers,
 * `scaledPicture`), over `matte` for a JPEG (blended in floats), read back
 * once: dithered to 8 bits on the GPU, or its floats for a `deep` file.
 * Each read goes a band of rows at a time.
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
  try {
    if (deep) {
      const floats = await floatPictureOf(device, drawn);
      // A deep file is written from its floats alone; its bytes are
      // `dither8`'s, the GPU's very bytes.
      const levels = () => dither8(floats) as Uint8ClampedArray<ArrayBuffer>;
      return {
        width,
        height,
        levels,
        floats: () => floats,
        canvas: () => canvasOfLevels(new ImageData(levels(), width, height)),
      };
    }
    const levels = await ditheredLevelsOf(device, drawn);
    let canvas: OffscreenCanvas | null = null;
    return {
      width,
      height,
      levels: () => levels,
      floats: () => ({ width, height, data: floatsOfBytes(levels) }),
      canvas: () => {
        canvas ??= canvasOfLevels(new ImageData(levels, width, height));
        return canvas;
      },
    };
  } finally {
    if (drawn !== picture) closePicture(device, drawn);
    if (scaled !== picture && scaled !== drawn) closePicture(device, scaled);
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

/** The frame as an AVIF, its boxes saying the space its numbers are in. */
async function avifOf(
  { levels, width, height }: Frame,
  quality: number,
  space: RgbSpaceId,
): Promise<Blob> {
  // A copy: the frame's own are read again for the next quality tried.
  const file = await avifOnFiles(
    { data: levels().slice(), width, height },
    quality,
  );
  const start = avifHeadLength(file);
  const { head } = avifSaying(file.subarray(0, start), file.length, {
    icc: spaceProfile(space)?.icc ?? null,
  });
  return new Blob([head, file.subarray(start)], { type: 'image/avif' });
}

/**
 * The frame as a file: TIFF, GIF, PNG-8 and the 16- and 32-bit files
 * (`deep`) by our own writers, an AVIF by its encoder, the rest as the browser encodes them; the
 * profile of the space its numbers are in embedded where it is written
 * (so a size limit counts it too).
 */
async function toBlob(
  frame: Frame,
  type: string,
  quality: number,
  making: Making = {},
  deep: DeepFile | null = null,
): Promise<Blob> {
  const space = (making.profile ?? 'srgb') as RgbSpaceId;
  if (deep) {
    // Deflated by the file workers, strips at once.
    const file = await encodeDeepFile(
      frame.floats(),
      deep,
      deflateOnFiles,
      space,
    );
    return new Blob([file as BlobPart], { type });
  }
  if (type === 'image/avif') return avifOf(frame, quality, space);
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
    async (scale, type) => bitmapFrame(bitmap, scale, type, settings.matte),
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
): Promise<Encoded> {
  return encodeFrames(
    picture,
    (scale, type, deep) =>
      pictureFrame(device, picture, scale, type, settings.matte, deep),
    settings,
    sourceType,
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
): Promise<Encoded> {
  const type = outputTypeOf(settings.format, sourceType);
  const { bits, cut } = outputBitsOf(type, settings.depth, settings.png8);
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
    const frame = await frameAt(1, type, Boolean(deep));
    return {
      blob: await toBlob(frame, type, settings.quality, settings, deep),
      width: frame.width,
      height: frame.height,
    };
  }

  const lossy = LOSSY.includes(type);
  const floor = lossy ? QUALITY_FLOOR : 100;
  const minScale = Math.min(1, MIN_SIDE / Math.min(size.width, size.height));
  let scale = 1;
  // Set on the first attempt; the loop always runs at least once.
  let at!: (quality: number) => Promise<Encoded>;
  for (let attempt = 0; attempt < SHRINK_ATTEMPTS; attempt++) {
    const frame = await frameAt(scale, type, Boolean(deep));
    at = async (quality) => ({
      blob: await toBlob(frame, type, quality, settings, deep),
      width: frame.width,
      height: frame.height,
    });
    const good = await bestQuality(at, target, floor, 100);
    if (good) {
      return scale < 1
        ? {
            ...good,
            note: `Shrunk to ${good.width}×${good.height} to fit ${kb(target)}.`,
          }
        : good;
    }
    if (!settings.shrink || scale <= minScale) break;
    // File size grows with pixel area, so shrink both sides by the square
    // root of how far off the floor quality is.
    const atFloor = await at(floor);
    scale = Math.max(
      minScale,
      scale * Math.sqrt(target / atFloor.blob.size) * 0.95,
    );
  }

  // Shrinking can't (or may not) go further: lower the quality instead.
  if (lossy) {
    const low = await bestQuality(at, target, 2, floor);
    if (low) {
      return {
        ...low,
        note: `Saved at low quality to fit ${kb(target)}. Allow shrinking for a cleaner result.`,
      };
    }
  }
  const smallest = await at(lossy ? 2 : 100);
  return {
    ...smallest,
    note: `Couldn’t get under ${kb(target)}. The smallest is ${kb(smallest.blob.size)}.`,
  };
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
