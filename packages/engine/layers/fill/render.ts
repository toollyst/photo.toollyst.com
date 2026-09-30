import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { fill } from './spec';

export const renderFill: LayerRenderer<typeof fill.props> = (input, props) => {
  const [canvas, context] = createCanvas(input.width, input.height);
  context.fillStyle = props.color;
  context.fillRect(0, 0, input.width, input.height);
  return canvas;
};
