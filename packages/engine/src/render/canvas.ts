import type { Affine } from '../core/place/affine';
import type { Raster } from '../layers/define';

/** The largest canvas a browser makes. The client lowers it on devices that allow less. */
export type CanvasLimit = { pixels: number; side: number };

export const DESKTOP_CANVAS_LIMIT: CanvasLimit = {
  pixels: 16384 * 16384,
  side: 16384,
};

let limit = DESKTOP_CANVAS_LIMIT;

export function setCanvasLimit(next: CanvasLimit) {
  limit = next;
}

/** How much a width × height image must shrink (≤ 1) to fit in a canvas. */
export function fitScale(
  width: number,
  height: number,
  within: CanvasLimit = limit,
): number {
  return Math.min(
    1,
    within.side / Math.max(width, height),
    Math.sqrt(within.pixels / (width * height)),
  );
}

const megapixels = (pixels: number) => Math.floor(pixels / 1e6);

let onCpu = false;

/**
 * Bench only: canvases made while on are drawn on the CPU (Chrome's
 * `willReadFrequently`), not by the GPU canvas, which draws a path's edge
 * pixel by its samples and differently by the canvas's size; so two
 * engines' drawings can be held to one rasteriser (docs/high-bit-pipeline.md
 * §7). Off, as the editor always is.
 */
export function drawOnCpu(on: boolean) {
  onCpu = on;
}

export function createCanvas(
  width: number,
  height: number,
): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (w > limit.side || h > limit.side || w * h > limit.pixels) {
    throw new Error(
      `The image would be too large (${w}×${h}). This device handles up to ${megapixels(limit.pixels)} MP.`,
    );
  }
  const canvas = new OffscreenCanvas(w, h);
  const context = onCpu
    ? canvas.getContext('2d', { willReadFrequently: true })
    : canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  context.imageSmoothingQuality = 'high';
  return [canvas, context];
}

/** The largest picture whose outlines are drawn finely, in pixels: an icon's. */
const FINE_PIXELS = 256 * 256;

/**
 * Whether outlines on a `width` × `height` picture are drawn finely
 * (`drawnFinely`). A canvas counts how much of an edge pixel a small
 * shape full of corners covers by a few samples; on a picture this small
 * every pixel is seen.
 */
export const isFine = (width: number, height: number) =>
  width * height <= FINE_PIXELS;

/** What `draw` draws through `transform` on a `width` × `height` canvas, drawn eight times as large and each pixel the mean of its 64. */
export function drawnFinely(
  width: number,
  height: number,
  [a, b, c, d, e, f]: Affine,
  draw: (context: OffscreenCanvasRenderingContext2D) => void,
): OffscreenCanvas {
  const [large, context] = createCanvas(width * 8, height * 8);
  context.setTransform(8 * a, 8 * b, 8 * c, 8 * d, 8 * e, 8 * f);
  draw(context);
  let drawn = large;
  for (const k of [4, 2, 1]) {
    const [half, to] = createCanvas(width * k, height * k);
    // Halved between four pixels: their mean.
    to.imageSmoothingQuality = 'low';
    to.drawImage(drawn, 0, 0, half.width, half.height);
    drawn = half;
  }
  return drawn;
}

/** A copy scaled to width × height. Drawn in one pass with high-quality smoothing. */
export function scaledCopy(
  bitmap: ImageBitmap,
  width: number,
  height: number,
): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.transferToImageBitmap();
}

/** Straight RGBA levels on a canvas of their own (what the browser's encoders take). */
export function canvasOfLevels(image: ImageData): OffscreenCanvas {
  const [canvas, context] = createCanvas(image.width, image.height);
  context.putImageData(image, 0, 0);
  return canvas;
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

/**
 * A copy of `input` with its RGBA bytes changed by `change`, in place:
 * the one pass every per-pixel adjustment makes.
 */
export function withPixels(
  input: Raster,
  change: (data: Uint8ClampedArray, width: number, height: number) => void,
): OffscreenCanvas {
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  change(image.data, canvas.width, canvas.height);
  context.putImageData(image, 0, 0);
  return canvas;
}

/** `top` drawn over `bottom`, as new pixels; both stay open. */
export function stacked(bottom: ImageBitmap, top: ImageBitmap): ImageBitmap {
  const [canvas, context] = createCanvas(bottom.width, bottom.height);
  context.drawImage(bottom, 0, 0);
  context.drawImage(top, 0, 0);
  return canvas.transferToImageBitmap();
}
