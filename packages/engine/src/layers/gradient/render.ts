import { isFieldShape } from '../../core/paint/gradient-field';
import { noiseRamp } from '../../core/paint/noise-gradient';
import { gradientStops } from '../../core/paint/paint-geometry';
import { createCanvas } from '../../render/canvas';
import { fieldCanvas, rampCanvas } from '../../render/gradient-field';
import type { LayerRenderer } from '../define';
import { noiseGradientOf } from '../noise-gradient';
import { withStops } from '../paint';
import { gradientLayerField } from './field';
import type { gradient } from './spec';

export const renderGradient: LayerRenderer<typeof gradient.props> = (
  input,
  props,
) => {
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const stops = gradientStops(props.from, props.stops, props.to, props.between);
  context.globalCompositeOperation = props.mix as GlobalCompositeOperation;
  const field = gradientLayerField(props, width, height);
  const noise = noiseGradientOf(props);
  if (noise) {
    // Photoshop's Noise gradient: its colors a ramp, every shape a field.
    context.drawImage(rampCanvas(width, height, field, noiseRamp(noise)), 0, 0);
    return canvas;
  }
  if (isFieldShape(props.shape)) {
    // Angle and diamond from the center, reflected through the middle.
    context.drawImage(fieldCanvas(width, height, field, stops), 0, 0);
    return canvas;
  }
  const { cx, cy, length } = field;
  let paint: CanvasGradient;
  if (props.shape === 'radial') {
    paint = context.createRadialGradient(cx, cy, 0, cx, cy, length);
  } else {
    // Along the angle, through the middle, over `reach` of the diagonal.
    const dx = Math.cos(field.direction) * length;
    const dy = Math.sin(field.direction) * length;
    paint = context.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  }
  withStops(paint, stops);
  context.fillStyle = paint;
  context.fillRect(0, 0, width, height);
  return canvas;
};
