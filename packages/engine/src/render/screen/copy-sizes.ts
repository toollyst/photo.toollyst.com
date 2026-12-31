import type { Rect, Size } from '../../core/types';

/*
 * The sizes of a picture's smaller copies: the preview a large photo is
 * computed on first (as photo editors do), the thumbnail, a frame for the
 * screen, the part of a picture an agent measures. Both engines take them
 * from here (the 8-bit one in `previews.ts`, `encode.ts`, `frames.ts`; the
 * GPU parts in `gpu/copies.ts`), so their copies are the same size. Pure.
 */

/** Previews are computed on a copy this many pixels on the long side. */
export const PREVIEW_SIDE = 2048;
/** Photos up to this long side are quick enough to preview at full size. */
export const PREVIEW_FROM = 2560;
/** A thumbnail fits a square this many pixels a side. */
export const THUMBNAIL_SIZE = 176;

/** How much smaller a photo's preview is; 1 when it is small enough to preview as it is. */
export function previewScaleOf(size: Size): number {
  const side = Math.max(size.width, size.height);
  return side > PREVIEW_FROM ? PREVIEW_SIDE / side : 1;
}

/** `size` times `scale`, in whole pixels, at least one a side. */
export function scaledSize(size: Size, scale: number): Size {
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}

/** A thumbnail's size: fit to `THUMBNAIL_SIZE`, never enlarged. */
export function thumbnailSizeOf(size: Size): Size {
  return scaledSize(
    size,
    Math.min(THUMBNAIL_SIZE / size.width, THUMBNAIL_SIZE / size.height, 1),
  );
}

/** `size` shrunk to `side` on its long side when larger (0: as it is), as a frame for the screen is. */
export function fitSide(size: Size, side: number): Size {
  const scale = side ? side / Math.max(size.width, size.height) : 1;
  // Read, not spread: an ImageBitmap's sides are getters on its prototype.
  return scale >= 1
    ? { width: size.width, height: size.height }
    : scaledSize(size, scale);
}

/**
 * `area` (0–1 of a `size` picture) in whole pixels: each edge rounded, at
 * least a pixel each way, so a part read at its own size is the picture's
 * own pixels.
 */
export function areaPixels(area: Rect, size: Size): Rect {
  const x = Math.round(area.x * size.width);
  const y = Math.round(area.y * size.height);
  return {
    x,
    y,
    width: Math.max(1, Math.round((area.x + area.width) * size.width) - x),
    height: Math.max(1, Math.round((area.y + area.height) * size.height) - y),
  };
}
