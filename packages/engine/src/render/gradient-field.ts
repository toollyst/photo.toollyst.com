import {
  fieldAt,
  type GradientField,
  paintField,
} from '../core/paint/gradient-field';
import type { GradientStop } from '../core/paint/paint-geometry';
import { paintSmooth } from '../core/paint/smooth-gradient';
import { withStops } from '../layers/paint';
import { createCanvas } from './canvas';

/** The gradient's colors as 256 straight RGBA colors, start to end, as the canvas mixes them. */
export function rampOf(stops: readonly GradientStop[]): Uint8ClampedArray {
  const [, context] = createCanvas(256, 1);
  context.fillStyle = withStops(
    context.createLinearGradient(0.5, 0, 255.5, 0),
    stops,
  );
  context.fillRect(0, 0, 256, 1);
  return context.getImageData(0, 0, 256, 1).data;
}

/** A see-through canvas of `width` × `height` with the field painted in the stops' colors, no bands in it. */
export function fieldCanvas(
  width: number,
  height: number,
  field: GradientField,
  stops: readonly GradientStop[],
): OffscreenCanvas {
  const [canvas, context] = createCanvas(width, height);
  const pixels = context.createImageData(canvas.width, canvas.height);
  paintSmooth(
    pixels.data,
    canvas.width,
    canvas.height,
    (x, y) => fieldAt(field, x, y),
    stops,
  );
  context.putImageData(pixels, 0, 0);
  return canvas;
}

/** A see-through canvas of `width` × `height` with the field painted in a ramp's 256 colors. */
export function rampCanvas(
  width: number,
  height: number,
  field: GradientField,
  ramp: Uint8ClampedArray,
): OffscreenCanvas {
  const [canvas, context] = createCanvas(width, height);
  const pixels = context.createImageData(canvas.width, canvas.height);
  paintField(pixels.data, canvas.width, canvas.height, field, ramp);
  context.putImageData(pixels, 0, 0);
  return canvas;
}
