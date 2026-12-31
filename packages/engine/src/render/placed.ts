// Worker only. A picture drawn into a box of the image (moved, scaled,
// turned, slanted, flipped; bent by perspective or a warp): what a Pixels
// layer does with its pixels and a layer (board) with what is on it.

import { placementBox } from '../core/place/geometry';
import { isDistorted, placeContext } from '../core/place/placement';
import type { Placement, Rect, Size } from '../core/types';
import { createCanvas } from './canvas';
import { drawDistorted } from './distort';

export function drawPlaced(
  picture: CanvasImageSource & { width: number; height: number },
  placement: Placement,
  image: Size,
): OffscreenCanvas {
  if (isDistorted(placement)) return drawDistorted(picture, placement, image);
  const [canvas, context] = createCanvas(image.width, image.height);
  const box = placementBox(placement, image);
  placeContext(context, placement, image);
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    picture,
    -box.width / 2,
    -box.height / 2,
    box.width,
    box.height,
  );
  return canvas;
}

/**
 * The part of `picture` in `area` (0–1 of it, reaching past it where it
 * likes: that part is clear), at the picture's own pixels: the smart
 * object's canvas a layer's transform moves.
 */
export function partOf(
  picture: CanvasImageSource & { width: number; height: number },
  area: Rect,
): OffscreenCanvas {
  const [canvas, context] = createCanvas(
    Math.max(1, Math.round(area.width * picture.width)),
    Math.max(1, Math.round(area.height * picture.height)),
  );
  context.drawImage(picture, -area.x * picture.width, -area.y * picture.height);
  return canvas;
}
