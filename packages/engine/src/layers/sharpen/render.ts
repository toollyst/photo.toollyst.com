import { sharpenPixels } from '../../filters/detail';
import { blurCanvas } from '../../render/blur';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { sharpen } from './spec';

export const renderSharpen: LayerRenderer<typeof sharpen.props> = (
  input,
  props,
  { scale },
) => {
  if (props.amount === 0) return input;
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const soft = blurCanvas(input, props.radius * scale)
    .getContext('2d')
    ?.getImageData(0, 0, canvas.width, canvas.height);
  if (!soft) return input;
  sharpenPixels(image.data, soft.data, canvas.width, canvas.height, {
    ...props,
    reach: props.radius * scale,
  });
  context.putImageData(image, 0, 0);
  return canvas;
};
