// Worker only. Strokes that reach only what is like the color under the
// brush (`Stroke.autoMask`): Lightroom's Auto Mask, Photoshop's Background
// Eraser and Color Replacement.

import type { Painted } from '../../brush/paint';
import { autoMaskWeights, type PixelBox } from '../../core/area/auto-mask';
import type { Pixels } from '../../core/color/palette';
import type { Stroke } from '../../core/types';
import { createCanvas } from '../canvas';
import { paintStrokes } from '../mask/mask-shapes';

/** A picture's pixels, read once when a stroke first asks. */
export function lazyPixels(
  picture: CanvasImageSource & { width: number; height: number },
) {
  let read: Pixels | null = null;
  return (): Pixels => {
    if (!read) {
      const [, context] = createCanvas(picture.width, picture.height);
      context.drawImage(picture, 0, 0);
      const { width, height } = picture;
      read = {
        width,
        height,
        data: context.getImageData(0, 0, width, height).data,
      };
    }
    return read;
  };
}

const inPixels = (stroke: Stroke, width: number, height: number) =>
  stroke.points.map((n, i) => n * (i % 2 ? height : width));

/** The part of the picture a plain stroke with an auto mask covers, and how far it reaches round its points; null when none. */
export function autoStrokeBox(
  stroke: Stroke,
  width: number,
  height: number,
): { box: PixelBox; reach: number } | null {
  const size = (stroke.size / 100) * Math.min(width, height);
  const reach = Math.ceil((size / 2) * (1 + (stroke.soft ?? 0) / 100) + 2);
  const points = inPixels(stroke, width, height);
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  const x = Math.max(0, Math.floor(Math.min(...xs) - reach));
  const y = Math.max(0, Math.floor(Math.min(...ys) - reach));
  const box: PixelBox = {
    x,
    y,
    width: Math.min(width, Math.ceil(Math.max(...xs) + reach)) - x,
    height: Math.min(height, Math.ceil(Math.max(...ys) + reach)) - y,
  };
  if (box.width <= 0 || box.height <= 0) return null;
  return { box, reach };
}

/**
 * A plain stroke with an auto mask drawn on `own` (its corner the box's,
 * drawing in the picture's pixels), as `paintStrokes` draws it, in
 * `color` (its own by default), then kept only where `picture` is like
 * the color under it.
 */
export function drawAutoStroke(
  own: OffscreenCanvasRenderingContext2D,
  { box, reach }: { box: PixelBox; reach: number },
  stroke: Stroke,
  width: number,
  height: number,
  picture: Pixels,
  color = stroke.color,
) {
  // How much of what is under it it takes is whoever lays it on's.
  const whole = { ...stroke, erase: false, color, cover: undefined };
  paintStrokes(own, [whole], width, height);
  const image = own.getImageData(0, 0, box.width, box.height);
  const weights = autoMaskWeights(
    picture,
    box,
    inPixels(stroke, width, height),
    reach,
    stroke.autoMask,
    stroke.sampleOnce,
    stroke.contiguous,
  );
  for (let k = 0; k < weights.length; k++) image.data[k * 4 + 3] *= weights[k];
  own.putImageData(image, 0, 0);
}

/**
 * A plain stroke (a line, as `paintStrokes` draws it) laid on `context`
 * only where `picture` is like the color under it; an erasing one takes
 * away only there.
 */
export function paintAutoStroke(
  context: OffscreenCanvasRenderingContext2D,
  stroke: Stroke,
  width: number,
  height: number,
  picture: Pixels,
) {
  const part = autoStrokeBox(stroke, width, height);
  if (!part) return;
  const { box } = part;
  const [canvas, own] = createCanvas(box.width, box.height);
  own.translate(-box.x, -box.y);
  drawAutoStroke(own, part, stroke, width, height, picture);
  context.globalCompositeOperation = stroke.erase
    ? 'destination-out'
    : 'source-over';
  context.globalAlpha = (stroke.cover ?? 100) / 100;
  context.drawImage(canvas, box.x, box.y);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
}

/** A brush stroke's paint (premultiplied) kept only where `picture` is like the color under it. */
export function weighPainted(
  painted: Painted,
  stroke: Stroke,
  width: number,
  height: number,
  picture: Pixels,
) {
  const size = (stroke.size / 100) * Math.min(width, height);
  // As far as its dabs may stray.
  const reach = (size / 2) * (1 + (stroke.brush?.scatter ?? 0) / 100) + 2;
  const weights = autoMaskWeights(
    picture,
    painted,
    inPixels(stroke, width, height),
    reach,
    stroke.autoMask,
    stroke.sampleOnce,
    stroke.contiguous,
  );
  for (let k = 0; k < weights.length; k++) {
    for (let c = 0; c < 4; c++) painted.data[k * 4 + c] *= weights[k];
  }
}

/**
 * Brush-mask strokes on `context`: plain ones together, those with an
 * auto mask each against `picture`.
 */
export function paintMaskStrokes(
  context: OffscreenCanvasRenderingContext2D,
  strokes: Stroke[],
  width: number,
  height: number,
  picture: () => Pixels,
  /** Each soft stroke is worked out only where it is (`paintStrokes`). */
  boxed = false,
) {
  let run: Stroke[] = [];
  for (const stroke of strokes) {
    if (stroke.autoMask === undefined) {
      run.push(stroke);
      continue;
    }
    if (run.length) paintStrokes(context, run, width, height, { boxed });
    run = [];
    paintAutoStroke(context, stroke, width, height, picture());
  }
  if (run.length) paintStrokes(context, run, width, height, { boxed });
}
