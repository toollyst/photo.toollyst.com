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
  if (props.color !== 'transparent') {
    context.fillStyle = props.color;
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(input, layout.x, layout.y);
  if (radius > 0) {
    // Cut to the rounded corners by how much of each pixel they cover:
    // a canvas drawn on the CPU clips a path's edge hard.
    context.globalCompositeOperation = 'destination-in';
    context.beginPath();
    context.roundRect(0, 0, width, height, radius);
    context.fill();
  }
  return canvas;
};
