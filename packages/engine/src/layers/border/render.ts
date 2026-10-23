import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { type border, borderLayout } from './spec';

export const renderBorder: LayerRenderer<typeof border.props> = (
  input,
  props,
) => {
  const layout = borderLayout(input, props);
  if (!layout) return input;
  const { width, height, radius } = layout;
  const [canvas, context] = createCanvas(width, height);
  context.beginPath();
  context.roundRect(0, 0, width, height, radius);
  context.clip();
  if (props.color !== 'transparent') {
    context.fillStyle = props.color;
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(input, layout.x, layout.y);
  return canvas;
};
