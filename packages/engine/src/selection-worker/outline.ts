import { type AreaSources, areaCanvas } from '../render/area';
import { maskBytes } from '../render/mask-bytes';
import type { PixelBytes } from '../render/protocol';
import type { DrawOutline } from './serve';

/** What an area no pixel tells of never asks for. */
const none = () => {
  throw new Error('This selection looks at the photo.');
};
const NOTHING: AreaSources = { layer: none, under: none, status: () => {} };

/**
 * An area drawn from the picture's size alone (`isAreaAlone`) as a mask, a
 * byte a pixel: the very drawing the render worker makes of it.
 */
export const drawOutline: DrawOutline = async (area, size) =>
  // Of the picture, such an area reads its size and nothing else.
  maskBytes(await areaCanvas(area, size as ImageBitmap, NOTHING));

/** A picture's straight RGBA bytes. */
export function pixelsOf(bitmap: ImageBitmap): PixelBytes {
  const { width, height } = bitmap;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser has no 2D canvas.');
  context.drawImage(bitmap, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  return { width, height, data: data as PixelBytes['data'] };
}
