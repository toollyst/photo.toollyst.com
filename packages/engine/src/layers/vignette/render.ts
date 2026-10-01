import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { vignette } from './spec';

export const renderVignette: LayerRenderer<typeof vignette.props> = (
  input,
  props,
) => {
  if (props.amount === 0) return input;
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);

  // Work in a space where the ellipse through the edge midpoints (or a
  // circle, at full roundness) has radius 1.
  const round = props.roundness / 100;
  const half = Math.hypot(width, height) / 2;
  const sx = (1 - round) * (width / 2) + round * half;
  const sy = (1 - round) * (height / 2) + round * half;
  const corner = Math.hypot(width / 2 / sx, height / 2 / sy);
  const start = corner * (props.size / 100);
  const end = Math.max(
    start + 0.001,
    start + (corner - start) * (props.softness / 100),
  );
  const color = props.amount > 0 ? '0,0,0' : '255,255,255';
  const alpha = Math.abs(props.amount) / 100;

  context.translate(width / 2, height / 2);
  context.scale(sx, sy);
  const gradient = context.createRadialGradient(0, 0, start, 0, 0, end);
  gradient.addColorStop(0, `rgba(${color},0)`);
  gradient.addColorStop(1, `rgba(${color},${alpha})`);
  context.fillStyle = gradient;
  context.fillRect(-corner, -corner, corner * 2, corner * 2);
  return canvas;
};
