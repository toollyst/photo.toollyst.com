import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { LOOKS, type Look, lookLine, lookMatrix, lookOffset } from './looks';
import type { filter } from './spec';

/** The look's tone line per channel as a byte table. */
function curves(look: Look): Uint8ClampedArray[] {
  return [0, 1, 2].map((channel) => {
    const [k, c] = lookLine(look, channel);
    const table = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) table[v] = k * v + c;
    return table;
  });
}

export const renderFilter: LayerRenderer<typeof filter.props> = (
  input,
  props,
) => {
  const look = LOOKS[props.look];
  if (!look || props.amount === 0) return input;
  const matrix = lookMatrix(look);
  const offset = lookOffset(look);
  const [red, green, blue] = curves(look);
  const mix = props.amount / 100;

  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const nr =
      red[clamp(matrix[0] * r + matrix[1] * g + matrix[2] * b + offset[0])];
    const ng =
      green[clamp(matrix[3] * r + matrix[4] * g + matrix[5] * b + offset[1])];
    const nb =
      blue[clamp(matrix[6] * r + matrix[7] * g + matrix[8] * b + offset[2])];
    data[i] = r + (nr - r) * mix;
    data[i + 1] = g + (ng - g) * mix;
    data[i + 2] = b + (nb - b) * mix;
  }
  context.putImageData(image, 0, 0);
  return canvas;
};
