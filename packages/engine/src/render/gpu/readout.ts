import {
  DITHER_ACROSS,
  DITHER_BITS,
  DITHER_DOWN,
  DITHER_START,
} from '../../codecs/dither';
import type { FloatPicture } from '../../codecs/float-picture';
import type { Rect } from '../../core/types';
import { canvasOfLevels } from '../canvas';
import { areaPixels, fitSide } from '../screen/copy-sizes';
import { scaledPicture, thumbnailPicture } from './copies';
import { sdrPicture } from './gain-map';
import {
  closePicture,
  floatsOf,
  type LevelReadout,
  levelsBy,
  type Picture,
  type PictureBox,
} from './picture';

/*
 * Worker only. A picture read back off the GPU for what takes it on the
 * CPU: a file's encoder, the agent's measures.
 * - 8 bits (JPEG, WebP, PNG, what a canvas encodes): dithered on the GPU
 *   (`codecs/dither.ts`'s threshold, the R2 sequence at the pixel, an
 *   ordered dither tied to the pixel's place), the very bytes `dither8`
 *   gives, a quarter of the floats' bytes to read back. Cut to 0–1 here
 *   and nowhere before.
 * - 16 and 32 bits: the floats as they are; the 16-bit writers round each
 *   sample to the nearest of 65536 levels (`sample16`), no dither (a step
 *   of 1/65535 is far under what shows).
 * - The agent's `check` and `sample`: floats, so they can say a value is
 *   brighter than white or outside sRGB.
 */

/**
 * The dither threshold and level in WGSL: `ditherThreshold` (as its
 * `DITHER_BITS`-bit step) and `ditherLevelOfBits`, in u32 arithmetic from
 * the float's bits, so no float rounding or fused multiply-add can make
 * a byte other than `dither8`'s.
 */
export const WGSL_DITHER = /* wgsl */ `
fn dither_threshold(p: vec2u) -> u32 {
  let at = ${DITHER_START}u + p.x * ${DITHER_ACROSS}u + p.y * ${DITHER_DOWN}u;
  return at >> ${32 - DITHER_BITS}u;
}
fn dither_level(v: f32, step: u32) -> u32 {
  let bits = bitcast<u32>(v);
  if (bits == 0u || bits > 0x7f800000u) { return 0u; }
  if (bits >= 0x3f800000u) { return 255u; }
  let product = ((bits & 0x7fffffu) | 0x800000u) * 255u;
  let shift = ${150 - DITHER_BITS}u - (bits >> 23u);
  var half = 0u;
  if (shift <= 32u) { half = product >> (shift - 1u); }
  return ((half >> 1u) + (half & 1u) + step) >> ${DITHER_BITS}u;
}
fn dither_levels(c: vec4f, p: vec2u) -> vec4u {
  let t = dither_threshold(p);
  return vec4u(
    dither_level(c.r, t),
    dither_level(c.g, t),
    dither_level(c.b, t),
    dither_level(c.a, t),
  );
}
`;

const DITHER: LevelReadout = {
  name: 'dither',
  code: /* wgsl */ `
${WGSL_DITHER}
fn levels(c: vec4f, p: vec2u) -> vec4u {
  return dither_levels(c, p);
}
`,
};

const wholeOf = (picture: Picture): PictureBox => ({
  x: 0,
  y: 0,
  width: picture.width,
  height: picture.height,
});

/**
 * The picture's straight RGBA in `box` (all of it by default) as 8-bit
 * levels, dithered at each pixel's place in the picture: what an 8-bit
 * file or a canvas takes. The bytes `dither8` gives the same floats.
 * Dithered and read a band of rows at a time (`levelsBy`); a band's bytes
 * are those it has in the whole, the threshold being the pixel's place
 * in the picture.
 */
export function ditheredLevelsOf(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox = wholeOf(picture),
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  return levelsBy(device, picture, DITHER, box);
}

/** The picture dithered to 8 bits as a bitmap (straight alpha): what a canvas encoder draws. */
export async function ditheredBitmapOf(
  device: GPUDevice,
  picture: Picture,
): Promise<ImageBitmap> {
  return createImageBitmap(
    new ImageData(
      await ditheredLevelsOf(device, picture),
      picture.width,
      picture.height,
    ),
    { premultiplyAlpha: 'none' },
  );
}

/**
 * The picture's floats in `box` (all of it by default), as they are:
 * what a 16- or 32-bit file writer takes (each rounds a sample to its own
 * depth; nothing is dithered).
 */
export async function floatPictureOf(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox = wholeOf(picture),
): Promise<FloatPicture> {
  return {
    width: box.width,
    height: box.height,
    data: await floatsOf(device, picture, box),
  };
}

/**
 * The part of the picture in `area` (0–1 of it) as floats, at most
 * `longestSide` on its long side, for the agent to measure: its own
 * pixels when it fits (values past white and outside sRGB as they are),
 * else drawn smaller (`scaledPicture`). The part's edges are whole pixels
 * (`areaPixels`).
 */
export async function measuredFloatsOf(
  device: GPUDevice,
  picture: Picture,
  area: Rect,
  longestSide: number,
): Promise<FloatPicture> {
  const box = areaPixels(area, picture);
  const size = fitSide(box, longestSide);
  if (size.width === box.width && size.height === box.height) {
    return floatPictureOf(device, picture, box);
  }
  const small = scaledPicture(device, picture, size, box);
  try {
    return await floatPictureOf(device, small);
  } finally {
    closePicture(device, small);
  }
}

/**
 * The picture's thumbnail as a PNG (`encode.ts`'s `thumbnailOf`): fit to
 * 176 px, over `matte` when given, dithered to 8 bits; an HDR photo's
 * (`light`) of its SDR picture.
 */
export async function thumbnailFileOf(
  device: GPUDevice,
  picture: Picture,
  matte?: string,
  light = false,
): Promise<Blob> {
  const small = thumbnailPicture(device, picture, matte);
  const thumbnail = light ? sdrPicture(device, small) : small;
  if (thumbnail !== small) closePicture(device, small);
  try {
    const { canvas } = await ditheredCanvasOf(device, thumbnail);
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    closePicture(device, thumbnail);
  }
}

/**
 * `box` of the picture (all of it by default) dithered to 8 bits
 * (`ditheredLevelsOf`), as levels and on a canvas of its own: what the
 * browser's encoders take, and a vector file's pictures.
 */
export async function ditheredCanvasOf(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox = wholeOf(picture),
): Promise<{ canvas: OffscreenCanvas; data: ImageData }> {
  const data = new ImageData(
    await ditheredLevelsOf(device, picture, box),
    box.width,
    box.height,
  );
  return { canvas: canvasOfLevels(data), data };
}
