import { type DeepFile, deepFileOf, encodeDeepFile } from '../codecs/deep-file';
import { floatsOfBytes } from '../codecs/float-picture';
import { encodeGif } from '../codecs/gif';
import { spaceProfile, withIcc } from '../codecs/icc-embed';
import { encodePng8 } from '../codecs/png8';
import { encodeTiff } from '../codecs/tiff';
import type { RgbSpaceId } from '../color/profiles';
import type { OutputSettings } from '../core/types';
import { outputBitsOf, outputTypeOf } from '../layers/encode/spec';
import { createCanvas } from './canvas';
import { thumbnailSizeOf } from './copy-sizes';
import { deflateOnFiles } from './files';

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

function draw(
  bitmap: ImageBitmap,
  scale: number,
  type: string,
  matte: string,
): OffscreenCanvas {
  const [canvas, context] = createCanvas(
    bitmap.width * scale,
    bitmap.height * scale,
  );
  if (type === 'image/jpeg') {
    context.fillStyle = matte;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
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

/**
 * The canvas as a file: TIFF, GIF, PNG-8 and the 16- and 32-bit files
 * (`deep`) by our own writers, the rest as the browser encodes them; the
 * profile of the space its numbers are in embedded where it is written
 * (so a size limit counts it too).
 */
async function toBlob(
  canvas: OffscreenCanvas,
  type: string,
  quality: number,
  making: Making = {},
  deep: DeepFile | null = null,
): Promise<Blob> {
  const space = (making.profile ?? 'srgb') as RgbSpaceId;
  const ours =
    deep ||
    type === 'image/tiff' ||
    type === 'image/gif' ||
    (type === 'image/png' && making.png8);
  const context = ours ? canvas.getContext('2d') : null;
  if (context) {
    const { width, height } = canvas;
    const { data } = context.getImageData(0, 0, width, height);
    if (deep) {
      // The 8-bit engine's bytes / 255 until the 32-bit engine hands its
      // floats over; deflated by the file workers, strips at once.
      const picture = { width, height, data: floatsOfBytes(data) };
      const file = await encodeDeepFile(picture, deep, deflateOnFiles, space);
      return new Blob([file as BlobPart], { type });
    }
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
    await canvas.convertToBlob({ type, quality: quality / 100 }),
    space,
  );
}

const kb = (bytes: number) => `${Math.ceil(bytes / 1000)} KB`;

/** Encodes with a fixed quality, or searches for the best quality under a target size. */
export async function encodeBitmap(
  bitmap: ImageBitmap,
  settings: OutputSettings,
  sourceType: string,
): Promise<Encoded> {
  const type = outputTypeOf(settings.format, sourceType);
  const { bits, cut } = outputBitsOf(type, settings.depth, settings.png8);
  const result = await encodeAs(bitmap, settings, type, deepFileOf(type, bits));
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
  bitmap: ImageBitmap,
  settings: OutputSettings,
  type: string,
  deep: DeepFile | null,
): Promise<Encoded> {
  // Decimal KB: fits forms and file browsers that count either way.
  const target = settings.targetKB * 1000;
  if (!target) {
    const canvas = draw(bitmap, 1, type, settings.matte);
    return {
      blob: await toBlob(canvas, type, settings.quality, settings, deep),
      width: canvas.width,
      height: canvas.height,
    };
  }

  const lossy = LOSSY.includes(type);
  const floor = lossy ? QUALITY_FLOOR : 100;
  const minScale = Math.min(
    1,
    MIN_SIDE / Math.min(bitmap.width, bitmap.height),
  );
  let scale = 1;
  // Set on the first attempt; the loop always runs at least once.
  let at!: (quality: number) => Promise<Encoded>;
  for (let attempt = 0; attempt < SHRINK_ATTEMPTS; attempt++) {
    const canvas = draw(bitmap, scale, type, settings.matte);
    at = async (quality) => ({
      blob: await toBlob(canvas, type, quality, settings, deep),
      width: canvas.width,
      height: canvas.height,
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
