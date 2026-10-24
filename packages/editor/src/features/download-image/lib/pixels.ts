import type { Size } from '@photo/engine';

import { pixelFileData } from '../../../shared/lib/pixel-file';

/** Pixels the worker drew (a float TIFF) as RGBA bytes, unpremultiplied, at `at` on a clear picture of `size`. */
export async function pixelsOf(blob: Blob, size: Size, at = { x: 0, y: 0 }) {
  const drawn = await pixelFileData(blob);
  if (
    drawn.width === size.width &&
    drawn.height === size.height &&
    !at.x &&
    !at.y
  ) {
    return drawn;
  }
  const out = new ImageData(size.width, size.height);
  // Only the part of the drawing on the picture.
  const left = Math.max(0, at.x);
  const right = Math.min(size.width, at.x + drawn.width);
  const top = Math.max(0, at.y);
  const bottom = Math.min(size.height, at.y + drawn.height);
  for (let y = top; right > left && y < bottom; y++) {
    const from = ((y - at.y) * drawn.width + (left - at.x)) * 4;
    out.data.set(
      drawn.data.subarray(from, from + (right - left) * 4),
      (y * size.width + left) * 4,
    );
  }
  return out;
}
