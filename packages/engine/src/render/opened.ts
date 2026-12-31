import { bytesOfFloats } from '../codecs/float-rows';
import type { OpenedBytes } from '../codecs/opened-file';
import type { ColorSettings } from '../color/settings';
import { toWorkingSpace, workingSpaceProgramOf } from '../color/working-space';
import { fitScale, limitOnGpu } from './canvas';
import { colorsOfFile, type FileColors, floatsOfColors } from './files';
import { programPicture } from './gpu/color-program';
import { gpuDevice } from './gpu/device';
import { finitePicture } from './gpu/math/finite';
import { inkLevelsOf, shownInkPicture } from './gpu/paint/ink';
import {
  closePicture,
  type Picture,
  pictureOfBitmap,
  pictureOfFloats,
} from './gpu/picture';
import { ditheredLevelsOf } from './gpu/readout';
import type { SeparatedInk } from './protocol';

/*
 * Worker only. A picture file the engine reads itself, onto the GPU in the
 * working space, in floats: a CMYK TIFF's ink shown through its profile
 * (`shownInkPicture`) and an RGB profile made of tables read by its own
 * steps for each pixel (`workingSpaceProgram`), where the 8-bit engine
 * reads 17 tables of 17³ and a 65³ grid of results; any other file
 * brought in on this thread exactly (`toWorkingSpace`); NaN and ±∞ cleaned
 * as they come in (`core/finite.ts`). A picture too
 * large for the GPU at once is worked out on this thread as before
 * (`floatsOfColors`). And a picture file separated for the press on the
 * GPU (`inkLevelsOf`), where the 8-bit engine reads a 33³ table.
 */

/** The size of a file's picture. */
const sizeOf = (colors: FileColors) => colors.floats ?? colors.ink;

/** True when the picture fits on the GPU at once (as the photo's source does). */
export const fitsOnGpu = (device: GPUDevice, colors: FileColors): boolean => {
  const { width, height } = sizeOf(colors);
  const limit = limitOnGpu(device.limits.maxTextureDimension2D);
  return fitScale(width, height, limit) >= 1;
};

/** A value a pixel as a picture's alpha (its colors 0). */
function alphaPicture(
  device: GPUDevice,
  width: number,
  height: number,
  alpha: Float32Array,
): Picture {
  const data = new Float32Array(width * height * 4);
  for (let p = 0; p < alpha.length; p++) data[p * 4 + 3] = alpha[p];
  return pictureOfFloats(device, width, height, data);
}

/** The file's colors on the GPU in the working space: a new picture. */
export function pictureOfColors(
  device: GPUDevice,
  colors: FileColors,
): Picture {
  if (colors.ink) {
    const { width, height, ink, alpha, icc } = colors.ink;
    const inks = pictureOfFloats(device, width, height, ink);
    const coverage = alpha ? alphaPicture(device, width, height, alpha) : null;
    try {
      return shownInkPicture(device, inks, coverage, icc);
    } finally {
      closePicture(device, inks);
      if (coverage) closePicture(device, coverage);
    }
  }
  const { floats } = colors;
  const { width, height } = floats;
  const program = workingSpaceProgramOf(floats);
  // NaN and ±∞ cleaned as they come in (`core/finite.ts`).
  if (!program) {
    return finitePicture(
      device,
      pictureOfFloats(device, width, height, toWorkingSpace(floats).data),
    );
  }
  const own = finitePicture(
    device,
    pictureOfFloats(device, width, height, floats.data),
  );
  try {
    return programPicture(device, own, program);
  } finally {
    closePicture(device, own);
  }
}

/**
 * A picture file the window can't decode (TIFF, OpenEXR …) as the 8-bit
 * engine's bytes and the bits a sample it had (`decode-picture`): ink and
 * a table profile through the GPU, dithered to 8 bits as every 8-bit file
 * is; any other file as `openedFileBytes` gives it.
 */
export async function openedPictureBytes(file: Blob): Promise<OpenedBytes> {
  const colors = await colorsOfFile(file);
  if (!colors) {
    throw new Error('This file is not a TIFF, OpenEXR or Photoshop file.');
  }
  const { width, height } = sizeOf(colors);
  const bits = (colors.floats ?? colors.ink).bits ?? 32;
  const skipped = colors.floats?.skipped;
  const told = skipped ? { skipped } : {};
  const device =
    colors.ink || workingSpaceProgramOf(colors.floats)
      ? await gpuDevice()
      : null;
  if (!device || !fitsOnGpu(device, colors)) {
    const { data } = await floatsOfColors(colors);
    return { width, height, data: bytesOfFloats(data), bits, ...told };
  }
  const picture = pictureOfColors(device, colors);
  try {
    const data = await ditheredLevelsOf(device, picture);
    return { width, height, data, bits, ...told };
  } finally {
    closePicture(device, picture);
  }
}

/**
 * A picture file on the GPU at its own depth: one the engine reads itself
 * in the working space (`pictureOfColors`), any other as the platform
 * decodes it, its numbers as they are. A new picture.
 */
async function pictureOfFile(device: GPUDevice, file: Blob): Promise<Picture> {
  const colors = await colorsOfFile(file);
  if (colors) return pictureOfColors(device, colors);
  const bitmap = await createImageBitmap(file, {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  try {
    return pictureOfBitmap(device, bitmap);
  } finally {
    bitmap.close();
  }
}

/**
 * A picture file as the press's ink (`separate`): read at its own depth,
 * separated in floats with `settings`, dithered to 8-bit ink; laid on
 * white first when `flat`.
 */
export async function separatedFile(
  file: Blob,
  settings: ColorSettings | undefined,
  flat: boolean,
): Promise<SeparatedInk> {
  const device = await gpuDevice();
  const picture = await pictureOfFile(device, file);
  try {
    const { ink, alpha, icc } = await inkLevelsOf(device, picture, settings, {
      flat,
    });
    const { width, height } = picture;
    return {
      ink: ink as Uint8Array<ArrayBuffer>,
      alpha: alpha as Uint8Array<ArrayBuffer>,
      icc,
      width,
      height,
    };
  } finally {
    closePicture(device, picture);
  }
}
