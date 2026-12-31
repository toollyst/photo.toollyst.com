import type { PixelBox } from '../../retouch/pixels';

/** The box of the pixels a mask covers (alpha over `threshold`, 0–255); null for none. */
export function maskBounds(
  alpha: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  /** Bytes per pixel and which one is the mask's (RGBA: 4, 3). */
  stride = 4,
  channel = 3,
  threshold = 8,
): PixelBox | null {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alpha[(y * width + x) * stride + channel] > threshold) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  return right < 0
    ? null
    : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}
