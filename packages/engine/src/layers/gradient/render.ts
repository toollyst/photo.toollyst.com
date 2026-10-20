import { type GradientField, isFieldShape } from '../../core/gradient-field';
import { type NoiseModel, noiseRamp } from '../../core/noise-gradient';
import { gradientStops } from '../../core/paint-geometry';
import { createCanvas } from '../../render/canvas';
import { fieldCanvas, rampCanvas } from '../../render/gradient-field';
import type { LayerRenderer } from '../define';
import { withStops } from '../paint';
import type { gradient } from './spec';

export const renderGradient: LayerRenderer<typeof gradient.props> = (
  input,
  props,
) => {
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const reach = props.reach / 100;
  const stops = gradientStops(props.from, props.stops, props.to);
  context.globalCompositeOperation = props.mix as GlobalCompositeOperation;
  if (props.gradientType === 'noise') {
    // Photoshop's Noise gradient: its colors a ramp, every shape a field.
    const middle = props.shape === 'linear' || props.shape === 'reflected';
    const diagonal = Math.hypot(width, height);
    const ramp = noiseRamp({
      roughness: props.roughness,
      model: props.colorModel as NoiseModel,
      low: [props.low1, props.low2, props.low3],
      high: [props.high1, props.high2, props.high3],
      restrict: props.restrict,
      transparency: props.transparency,
      seed: props.seed,
    });
    const field = rampCanvas(
      width,
      height,
      {
        shape: props.shape as GradientField['shape'],
        cx: middle ? width / 2 : (width * props.x) / 100,
        cy: middle ? height / 2 : (height * props.y) / 100,
        direction: ((props.angle - 90) * Math.PI) / 180,
        length: middle ? (diagonal / 2) * reach : diagonal * reach,
      },
      ramp,
    );
    context.drawImage(field, 0, 0);
    return canvas;
  }
  if (isFieldShape(props.shape)) {
    // Angle and diamond from the center, reflected through the middle.
    const middle = props.shape === 'reflected';
    const field = fieldCanvas(
      width,
      height,
      {
        shape: props.shape,
        cx: middle ? width / 2 : (width * props.x) / 100,
        cy: middle ? height / 2 : (height * props.y) / 100,
        direction: ((props.angle - 90) * Math.PI) / 180,
        length: Math.hypot(width, height) * (middle ? reach / 2 : reach),
      },
      stops,
    );
    context.drawImage(field, 0, 0);
    return canvas;
  }
  let paint: CanvasGradient;
  if (props.shape === 'radial') {
    const x = (width * props.x) / 100;
    const y = (height * props.y) / 100;
    paint = context.createRadialGradient(
      x,
      y,
      0,
      x,
      y,
      Math.hypot(width, height) * reach,
    );
  } else {
    // Along the angle, through the middle, over `reach` of the diagonal.
    const theta = ((props.angle - 90) * Math.PI) / 180;
    const half = (Math.hypot(width, height) / 2) * reach;
    const dx = Math.cos(theta) * half;
    const dy = Math.sin(theta) * half;
    paint = context.createLinearGradient(
      width / 2 - dx,
      height / 2 - dy,
      width / 2 + dx,
      height / 2 + dy,
    );
  }
  withStops(paint, stops);
  context.fillStyle = paint;
  context.fillRect(0, 0, width, height);
  return canvas;
};
