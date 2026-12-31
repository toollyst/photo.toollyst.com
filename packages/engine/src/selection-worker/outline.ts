import type { Size } from '../core/types';
import { type AreaSources, areaAlpha, areaEdge } from '../render/mask/area';
import { edges } from '../render/mask/area-edge';
import type { PixelBytes } from '../render/protocol';
import type { DrawOutline } from './serve';

/** What an area no pixel tells of never asks for. */
const none = () => {
  throw new Error('This selection looks at the photo.');
};
const sourcesOf = ({ width, height }: Size): AreaSources => ({
  layer: none,
  under: none,
  status: () => {},
  // What it is refined on is told by a picture's size alone.
  picture: `${width}×${height}`,
});

/**
 * An area drawn from the picture's size alone (`isAreaAlone`) as a mask, a
 * byte a pixel: the very drawing the render worker makes of it. Of the
 * picture, such an area reads its size and nothing else.
 */
export const drawOutline: DrawOutline = {
  mask: async (area, size, live) =>
    new Uint8Array(
      (await areaAlpha(area, size as ImageBitmap, { ...sourcesOf(size), live }))
        .data,
    ),
  edge: (area, size, known) =>
    areaEdge(area, size as ImageBitmap, sourcesOf(size), known),
  kept: () => edges.bytes,
};

/** A picture's straight RGBA bytes, made this large. */
export function pixelsOf(
  bitmap: ImageBitmap,
  { width, height }: Size = bitmap,
): PixelBytes {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser has no 2D canvas.');
  context.drawImage(bitmap, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  return { width, height, data: data as PixelBytes['data'] };
}
