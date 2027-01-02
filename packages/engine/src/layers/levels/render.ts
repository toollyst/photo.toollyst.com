import { levelOf, levelsBounds, lumaLevel } from '../../adjust/levels';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { levels } from './spec';

export const renderLevels: LayerRenderer<typeof levels.props> = (
  input,
  props,
) => {
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const total = data.length / 4;

  let histograms: Uint32Array[] | null = null;
  if (props.auto) {
    histograms = [0, 1, 2, 3].map(() => new Uint32Array(256));
    for (let i = 0; i < data.length; i += 4) {
      histograms[0][data[i]]++;
      histograms[1][data[i + 1]]++;
      histograms[2][data[i + 2]]++;
      histograms[3][lumaLevel(data[i], data[i + 1], data[i + 2])]++;
    }
  }
  const bounds = levelsBounds(props, histograms, total);
  const tables = bounds.map((channel, c) => {
    const table = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) table[v] = levelOf(v, channel, props, c);
    return table;
  });
  for (let i = 0; i < data.length; i += 4) {
    data[i] = tables[0][data[i]];
    data[i + 1] = tables[1][data[i + 1]];
    data[i + 2] = tables[2][data[i + 2]];
  }
  context.putImageData(image, 0, 0);
  return canvas;
};
