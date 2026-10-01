import { createCanvas } from '../../render/canvas';
import { withinRegion } from '../../render/region';
import type { LayerRenderer } from '../define';
import type { pixelate } from './spec';

export const renderPixelate: LayerRenderer<typeof pixelate.props> = (
  input,
  props,
) => {
  const block = Math.max(
    1,
    (Math.max(input.width, input.height) * props.size) / 100,
  );
  const [small, smallContext] = createCanvas(
    Math.max(1, Math.round(input.width / block)),
    Math.max(1, Math.round(input.height / block)),
  );
  smallContext.drawImage(input, 0, 0, small.width, small.height);

  if (props.levels >= 2) {
    const image = smallContext.getImageData(0, 0, small.width, small.height);
    const step = 255 / (props.levels - 1);
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = Math.round(data[i] / step) * step;
      data[i + 1] = Math.round(data[i + 1] / step) * step;
      data[i + 2] = Math.round(data[i + 2] / step) * step;
    }
    smallContext.putImageData(image, 0, 0);
  }

  const [canvas, context] = createCanvas(input.width, input.height);
  context.imageSmoothingEnabled = false;
  context.drawImage(small, 0, 0, input.width, input.height);
  return withinRegion(input, canvas, props);
};
