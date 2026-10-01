import { curveTable } from '../../core/curve';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { curve } from './spec';

export const renderCurve: LayerRenderer<typeof curve.props> = (
  input,
  props,
) => {
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const { rgb, red, green, blue } = props.curve;
  const master = curveTable(rgb);
  // Each channel's own curve first, then the one for all of them.
  const tables = [red, green, blue].map((points) => {
    const own = curveTable(points);
    return own.map((v) => master[v]);
  });
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const [r, g, b] = tables;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r[data[i]];
    data[i + 1] = g[data[i + 1]];
    data[i + 2] = b[data[i + 2]];
  }
  context.putImageData(image, 0, 0);
  return canvas;
};
