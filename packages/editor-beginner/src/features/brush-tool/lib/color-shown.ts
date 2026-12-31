import type { Size } from '@photo/engine';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { shownPart } from '../../../shared/model/tools/strokes';

const hex = (value: number) => value.toString(16).padStart(2, '0');

let reader: OffscreenCanvasRenderingContext2D | null = null;

/** The color the stage shows at a pixel of the photo, what is just painted with it (#rrggbb); null off it, or where it is seen through. */
export function colorShown(
  photoId: string,
  { x, y }: XY,
  { width, height }: Size,
): string | null {
  if (x < 0 || y < 0 || x >= width || y >= height) return null;
  const picture = shownPart(photoId, {
    x: Math.floor(x) / width,
    y: Math.floor(y) / height,
    width: 1 / width,
    height: 1 / height,
  });
  if (!picture) return null;
  reader ??= new OffscreenCanvas(1, 1).getContext('2d', {
    willReadFrequently: true,
  });
  if (!reader) return null;
  reader.clearRect(0, 0, 1, 1);
  reader.drawImage(picture, 0, 0, 1, 1);
  picture.close();
  const [r, g, b, a] = reader.getImageData(0, 0, 1, 1).data;
  return a < 128 ? null : `#${hex(r)}${hex(g)}${hex(b)}`;
}
