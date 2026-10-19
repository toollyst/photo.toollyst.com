// Worker only. A picture drawn into a box of the image (moved, scaled,
// turned, slanted, flipped; bent by perspective or a warp): what a Pixels
// layer does with its pixels and a layer (board) with what is on it.

import { placementBox } from '../core/geometry';
import { isDistorted, placeContext } from '../core/placement';
import type { Placement, Size } from '../core/types';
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
