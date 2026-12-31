import { type DeepFile, deepFileOf, encodeDeepFile } from '../codecs/deep-file';
import type { FloatRows } from '../codecs/float-bands';
import { floatsOfBytes } from '../codecs/float-picture';
import { type GainMapNumbers, pastWhite } from '../codecs/gain-map';
import { avifWithColors, gainMapAvif } from '../codecs/gain-map-avif';
import { gainMapJpeg } from '../codecs/gain-map-jpeg';
import { encodeGif } from '../codecs/gif';
import { spaceProfile, withIcc } from '../codecs/icc-embed';
import { encodePng8 } from '../codecs/png8';
import { encodeTiff } from '../codecs/tiff';
import { writeIcc } from '../color/icc-file';
import { RGB_SPACES, type RgbSpaceId } from '../color/profiles';
import type { OutputSettings, Size } from '../core/types';
import { EXR, outputBitsOf, outputTypeOf } from '../layers/encode/spec';
import { askAvif } from './avif-asks';
import { canvasOfLevels, createCanvas } from './canvas';
import { deflateOnFiles, filesDeflater } from './files';
import { mattedPicture, scaledPicture } from './gpu/copies';
import { gainPicture, lightCounts, sdrPicture } from './gpu/gain-map';
import { closePicture, floatsOf, type Picture } from './gpu/picture';
import { ditheredLevelsOf } from './gpu/readout';
import { scaledSize, thumbnailSizeOf } from './screen/copy-sizes';

const AVIF = 'image/avif';
const LOSSY = ['image/jpeg', 'image/webp', AVIF];
const SEARCH_STEPS = 7;
/** An AVIF takes seconds: with the lowest quality first, four tries a size at most. */
const AVIF_SEARCH_STEPS = 3;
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
        /** An HDR photo's gain map, for a file that holds one. */
        gain?: Gain;
      }
    /** Ten bits a sample, for an AVIF. */
    | {
        deep?: undefined;
        ten: Uint16Array<ArrayBuffer>;
        gain?: Gain;
      }
  );

/** A gain map (gray, the picture's size) and how it is read. */
type Gain = {
  levels: Uint8ClampedArray<ArrayBuffer>;
  numbers: GainMapNumbers;
};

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

/** An HDR photo's light, for its files: the space the picture's numbers are in, and whether the file is to hold it as a gain map. */
type Light = { space: RgbSpaceId; kept: boolean };

/** The gain map of an HDR picture; none when nothing in it is past white. */
async function gainOfPicture(
  device: GPUDevice,
  picture: Picture,
  space: RgbSpaceId,
): Promise<Gain | undefined> {
  const counts = await lightCounts(device, picture, space);
  if (!pastWhite(counts)) return undefined;
  const { gain, numbers } = await gainPicture(device, picture, space, counts);
  try {
    // Dithered, as every 8-bit picture: a smooth sky's light has no steps.
    return { levels: await ditheredLevelsOf(device, gain), numbers };
  } finally {
    closePicture(device, gain);
  }
}

/** Rows read back at once for ten bits. */
const TEN_BIT_ROWS = 512;

/** The picture's samples as ten bits, cut to 0–1. */
async function tenBitsOf(
  device: GPUDevice,
  picture: Picture,
): Promise<Uint16Array<ArrayBuffer>> {
  const { width, height } = picture;
  const out = new Uint16Array(width * height * 4);
  for (let y = 0; y < height; y += TEN_BIT_ROWS) {
    const rows = Math.min(TEN_BIT_ROWS, height - y);
    const floats = await floatsOf(device, picture, {
      x: 0,
      y,
      width,
      height: rows,
    });
    const at = y * width * 4;
    for (let i = 0; i < floats.length; i++) {
      out[at + i] = Math.round(Math.min(1, Math.max(0, floats[i])) * 1023);
    }
  }
  return out;
}

/** Files that hold light past white as it is: 32-bit ones and OpenEXR's. */
const holdsLight = (deep: DeepFile) => deep.bits === 32 || deep.type === EXR;

/**
 * The picture at `scale` (each pixel the exact mean of what it covers,
 * `scaledPicture`), over `matte` for a JPEG (blended in floats): dithered
 * to 8 bits on the GPU and read back once, or its floats for a `deep`
 * file, read as the file is written. An HDR photo's (`light`): its SDR
 * picture, but for a file that holds light past white itself.
 */
async function pictureFrame(
  device: GPUDevice,
  picture: Picture,
  scale: number,
  type: string,
  matte: string,
  deep: DeepFile | null,
  light: Light | null,
): Promise<Frame> {
  const scaled =
    scale < 1
      ? scaledPicture(device, picture, scaledSize(picture, scale))
      : picture;
  const whole =
    type === 'image/jpeg' ? mattedPicture(device, scaled, matte) : scaled;
  const drawn =
    light && !(deep && holdsLight(deep))
      ? sdrPicture(device, whole, light.space)
      : whole;
  const { width, height } = drawn;
  const close = () => {
    for (const made of new Set([drawn, whole, scaled])) {
      if (made !== picture) closePicture(device, made);
    }
  };
  if (deep) {
    const rows = (top: number, count: number) =>
      floatsOf(device, drawn, { x: 0, y: top, width, height: count });
    return { width, height, close, deep: { width, height, rows } };
  }
  try {
    const gain =
      light?.kept && (type === 'image/jpeg' || type === AVIF)
        ? await gainOfPicture(device, whole, light.space)
        : undefined;
    if (type === AVIF) {
      const ten = await tenBitsOf(device, drawn);
      return { width, height, close: () => {}, ten, gain };
    }
    const levels = await ditheredLevelsOf(device, drawn);
    let canvas: OffscreenCanvas | null = null;
    return {
      width,
      height,
      close: () => {},
      gain,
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

/** What is asked for while a file is made, by whoever wants it. */
export type EncodeWork = {
  /** `work`, given up as soon as the file is not wanted any more. */
  wanted?: <T>(work: Promise<T>) => Promise<T>;
  /** Told what is being made (English), and how much of it is done. */
  status?: (message: string) => void;
  progress?: (done: number, total: number) => void;
};

/** Why a picture has no file: nothing else is saved in its place. */
export class UnmadeError extends Error {}

const jpegOf = async (canvas: OffscreenCanvas, quality: number) =>
  canvas.convertToBlob({ type: 'image/jpeg', quality: quality / 100 });

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

/** What an AVIF says its colors are: numbers where there are some, else the space's profile. */
function avifColorsOf(space: RgbSpaceId) {
  if (space === 'srgb') return { primaries: 1, transfer: 13 };
  if (space === 'display-p3') return { primaries: 12, transfer: 13 };
  return { icc: writeIcc(RGB_SPACES[space]) };
}

/** An AVIF of ten bits, and its gain map's in it, each encoded in the AVIF worker. */
async function avifOf(
  frame: Extract<Frame, { ten: unknown }>,
  quality: number,
  space: RgbSpaceId,
  { wanted = (work) => work, status, progress }: EncodeWork,
): Promise<Blob> {
  const { width, height, gain } = frame;
  status?.('Making the AVIF…');
  // Copies: a size limit encodes them again.
  const asks = [
    askAvif({
      picture: { width, height, bits: 10, data: frame.ten.slice() },
      quality,
      gray: false,
    }),
    ...(gain
      ? [
          askAvif({
            picture: { width, height, bits: 8, data: gain.levels.slice() },
            quality,
            gray: true,
          }),
        ]
      : []),
  ];
  let made = 0;
  progress?.(made, asks.length);
  try {
    const [base, map] = await wanted(
      Promise.all(
        asks.map(async (ask) => {
          const file = await ask.file.catch((error) => {
            throw new UnmadeError(error.message);
          });
          progress?.(++made, asks.length);
          return file;
        }),
      ),
    );
    const colors = avifColorsOf(space);
    const file =
      gain && map
        ? gainMapAvif(base, map, gain.numbers, colors)
        : space === 'srgb'
          ? base
          : avifWithColors(base, colors);
    return new Blob([file], { type: AVIF });
  } finally {
    // Whatever came of it, nothing of it goes on.
    for (const ask of asks) ask.stop();
  }
}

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
  work: EncodeWork = {},
): Promise<Encoded> {
  const { width, height } = frame;
  if ('ten' in frame) {
    const space = (making.profile ?? 'srgb') as RgbSpaceId;
    return { blob: await avifOf(frame, quality, space, work), width, height };
  }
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
  frame: Extract<Frame, { levels: unknown }>,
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
  const file = await tagged(
    await frame.canvas().convertToBlob({ type, quality: quality / 100 }),
    space,
  );
  const { gain } = frame;
  if (type !== 'image/jpeg' || !gain) return file;
  // The profile in first: what follows says where the gain map is.
  const { width, height } = frame;
  const map = await jpegOf(
    canvasOfLevels(new ImageData(gain.levels, width, height)),
    quality,
  );
  return new Blob(
    [gainMapJpeg(await bytesOf(file), await bytesOf(map), gain.numbers)],
    { type },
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
      bitmapFrame(bitmap, scale, type, settings.matte, deep !== null),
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
  /** An HDR photo's (`isHdr`): files that don't hold light past white show its SDR picture. */
  hdr = false,
  work?: EncodeWork,
): Promise<Encoded> {
  const light = hdr
    ? {
        space: (settings.profile ?? 'srgb') as RgbSpaceId,
        kept: settings.hdr === true,
      }
    : null;
  return encodeFrames(
    picture,
    (scale, type, deep) =>
      pictureFrame(device, picture, scale, type, settings.matte, deep, light),
    settings,
    sourceType,
    sourceBits,
    work,
  );
}

/** A picture's frame at `scale`, for a file of `type` (`deep`: 16 or 32 bits). */
type FrameAt = (
  scale: number,
  type: string,
  deep: DeepFile | null,
) => Promise<Frame>;

/** The file the settings ask for from `size`'s frames, with a note where it isn't quite that. */
async function encodeFrames(
  size: Size,
  frameAt: FrameAt,
  settings: OutputSettings,
  sourceType: string,
  sourceBits?: number,
  work?: EncodeWork,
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
    work,
  );
  if (result.blob.type !== type) {
    result.note = `This browser can’t save ${LABELS[type] ?? type}, so the output is ${LABELS[result.blob.type] ?? result.blob.type}.`;
  } else if (cut && type === AVIF) {
    result.note = 'AVIF is saved at 10 bits a sample.';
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
  steps = SEARCH_STEPS,
): Promise<Encoded | null> {
  const floor = await at(lo);
  if (floor.blob.size > target) return null;
  let best = floor;
  let low = lo;
  let high = hi;
  for (let i = 0; i < steps && high - low > 1; i++) {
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
  work?: EncodeWork,
): Promise<Encoded> {
  // Decimal KB: fits forms and file browsers that count either way.
  const target = settings.targetKB * 1000;
  if (!target) {
    return withFrame(await frameAt(1, type, deep), (frame) =>
      fileOf(frame, type, settings.quality, settings, deep, work),
    );
  }

  const lossy = LOSSY.includes(type);
  const floor = lossy ? QUALITY_FLOOR : 100;
  const steps = type === AVIF ? AVIF_SEARCH_STEPS : SEARCH_STEPS;
  const minScale = Math.min(1, MIN_SIDE / Math.min(size.width, size.height));
  let scale = 1;
  for (let attempt = 0; ; attempt++) {
    const last = attempt === SHRINK_ATTEMPTS - 1;
    const made = await withFrame(
      await frameAt(scale, type, deep),
      async (frame): Promise<Encoded | number> => {
        /** Each quality made once. */
        const tried = new Map<number, Promise<Encoded>>();
        const at = (quality: number) => {
          let file = tried.get(quality);
          if (!file) {
            file = fileOf(frame, type, quality, settings, deep, work);
            tried.set(quality, file);
          }
          return file;
        };
        const good = await bestQuality(at, target, floor, 100, steps);
        if (good) {
          return scale < 1
            ? noted(
                good,
                `Shrunk to ${good.width}×${good.height} to fit ${kb(target)}.`,
              )
            : good;
        }
        if (last || !settings.shrink || scale <= minScale) {
          // The floor was made; the rest of an AVIF's tries at a size.
          return smallestOf(at, target, floor, lossy, steps - 1);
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
  steps: number,
): Promise<Encoded> {
  if (lossy) {
    const low = await bestQuality(at, target, 2, floor, steps);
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
