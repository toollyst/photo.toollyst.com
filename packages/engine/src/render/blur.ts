import { boxBlur } from '../core/pixels/box-blur';
import { createCanvas } from './canvas';

type Source = ImageBitmap | OffscreenCanvas;

/**
 * A Gaussian-like blur. Large radii blur a smaller copy and scale it back up,
 * which looks the same and is much faster.
 */
export function blurCanvas(source: Source, radius: number): OffscreenCanvas {
  const { width, height } = source;
  const scale = Math.min(1, 4 / Math.max(radius, 0.001));
  const [small, smallContext] = createCanvas(
    Math.max(1, Math.round(width * scale)),
    Math.max(1, Math.round(height * scale)),
  );
  smallContext.drawImage(source, 0, 0, small.width, small.height);
  const sigma = radius * scale;
  if (sigma >= 0.3) {
    const image = smallContext.getImageData(0, 0, small.width, small.height);
    boxBlur(image.data, small.width, small.height, sigma);
    smallContext.putImageData(image, 0, 0);
  }
  if (scale === 1) return small;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(small, 0, 0, width, height);
  return canvas;
}
