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
  const data = image.data;
  const blurred = soft.data;
  const amount = props.amount / 100;
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const diff = data[i + c] - blurred[i + c];
      if (Math.abs(diff) >= props.threshold) data[i + c] += diff * amount;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
};
