import type { Raster } from '../layers/define';

/** Browsers cap canvas area; stay well under the smallest common limit. */
export const MAX_PIXELS = 16384 * 16384;
export const MAX_SIDE = 16384;

export function createCanvas(
  width: number,
  height: number,
): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) {
    throw new Error(`The image would be too large (${w}×${h}).`);
  }
  const canvas = new OffscreenCanvas(w, h);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  context.imageSmoothingQuality = 'high';
  return [canvas, context];
}

export function toBitmap(raster: Raster): ImageBitmap {
  return raster instanceof ImageBitmap
    ? raster
    : raster.transferToImageBitmap();
}

/** Fills with a color, or leaves the canvas clear for `transparent`. */
export function fillBackground(
  context: OffscreenCanvasRenderingContext2D,
  color: string,
): void {
  if (color === 'transparent') return;
  context.save();
  context.fillStyle = color;
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  context.restore();
}
