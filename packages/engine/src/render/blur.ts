import { boxBlurDrawn } from '../core/pixels/box-blur';
import type { PixelBox } from '../retouch/pixels';
import { createCanvas } from './canvas';

type Source = ImageBitmap | OffscreenCanvas;

/** A picture, and the box of its pixels past which it is clear, as far as that is known. */
export type Within = { canvas: OffscreenCanvas; box: PixelBox };

/** All of a canvas, for one not known to be clear anywhere. */
export const anywhere = (canvas: OffscreenCanvas): Within => ({
  canvas,
  box: { x: 0, y: 0, width: canvas.width, height: canvas.height },
});

/**
 * A Gaussian-like blur. Large radii blur a smaller copy and scale it back up,
 * which looks the same and is much faster. Only round what is drawn: a mask
 * of a small part of a large photo costs that part.
 */
export function blurredWithin(source: Source, radius: number): Within {
  const { width, height } = source;
  const scale = Math.min(1, 4 / Math.max(radius, 0.001));
  const [small, smallContext] = createCanvas(
    Math.max(1, Math.round(width * scale)),
    Math.max(1, Math.round(height * scale)),
  );
  smallContext.drawImage(source, 0, 0, small.width, small.height);
  const sigma = radius * scale;
  if (sigma < 0.3) return anywhere(small);
  const { width: wide, height: high } = small;
  const image = smallContext.getImageData(0, 0, wide, high);
  const drawn = boxBlurDrawn(image.data, wide, high, sigma) ?? {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  smallContext.putImageData(
    image,
    0,
    0,
    drawn.x,
    drawn.y,
    drawn.width,
    drawn.height,
  );
  if (scale === 1) return { canvas: small, box: drawn };
  const [canvas, context] = createCanvas(width, height);
  // Scaled up, a pixel reaches half of one of the small ones past itself.
  const x = Math.max(0, Math.floor(((drawn.x - 1) * width) / wide));
  const y = Math.max(0, Math.floor(((drawn.y - 1) * height) / high));
  const right = Math.ceil(((drawn.x + drawn.width + 1) * width) / wide);
  const bottom = Math.ceil(((drawn.y + drawn.height + 1) * height) / high);
  const box = {
    x,
    y,
    width: Math.min(width, right) - x,
    height: Math.min(height, bottom) - y,
  };
  context.beginPath();
  context.rect(box.x, box.y, box.width, box.height);
  context.save();
  context.clip();
  context.drawImage(small, 0, 0, width, height);
  context.restore();
  return { canvas, box };
}

/** `blurredWithin`'s picture. */
export const blurCanvas = (source: Source, radius: number): OffscreenCanvas =>
  blurredWithin(source, radius).canvas;
