import { createCanvas } from './canvas';

type Source = ImageBitmap | OffscreenCanvas;

/** Widths of three box blurs that together approximate a Gaussian with `sigma`. */
function boxSizes(sigma: number): number[] {
  const ideal = Math.sqrt((12 * sigma * sigma) / 3 + 1);
  let lower = Math.floor(ideal);
  if (lower % 2 === 0) lower--;
  const upper = lower + 2;
  const m = Math.round(
    (12 * sigma * sigma - 3 * lower * lower - 12 * lower - 9) /
      (-4 * lower - 4),
  );
  return [0, 1, 2].map((i) => (i < m ? lower : upper));
}

/** One horizontal or vertical box blur pass over RGBA data, edges clamped. */
function boxPass(
  from: Uint8ClampedArray,
  to: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  horizontal: boolean,
) {
  const lines = horizontal ? height : width;
  const length = horizontal ? width : height;
  const stride = horizontal ? 4 : width * 4;
  const scale = 1 / (radius * 2 + 1);
  for (let line = 0; line < lines; line++) {
    const start = horizontal ? line * width * 4 : line * 4;
    for (let channel = 0; channel < 4; channel++) {
      const base = start + channel;
      let sum = from[base] * (radius + 1);
      for (let i = 1; i <= radius; i++) {
        sum += from[base + Math.min(i, length - 1) * stride];
      }
      for (let i = 0; i < length; i++) {
        to[base + i * stride] = sum * scale;
        const add = Math.min(i + radius + 1, length - 1);
        const drop = Math.max(i - radius, 0);
        sum += from[base + add * stride] - from[base + drop * stride];
      }
    }
  }
}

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
    const buffer = new Uint8ClampedArray(image.data.length);
    for (const size of boxSizes(sigma)) {
      const r = Math.max(0, (size - 1) / 2);
      boxPass(image.data, buffer, small.width, small.height, r, true);
      boxPass(buffer, image.data, small.width, small.height, r, false);
    }
    smallContext.putImageData(image, 0, 0);
  }
  if (scale === 1) return small;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(small, 0, 0, width, height);
  return canvas;
}
