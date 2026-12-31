import { whiteBalance } from '../../core/color/white-balance';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { balance } from './spec';

export const renderBalance: LayerRenderer<typeof balance.props> = (
  input,
  props,
) => {
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  whiteBalance(image, props.area);
  context.putImageData(image, 0, 0);
  return canvas;
};
