import { applyLut } from '../../core/color/lut';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { lut } from './spec';
import { lutTableOf } from './table';

export const renderLut: LayerRenderer<typeof lut.props> = async (
  input,
  props,
) => {
  if (!props.lut.asset) return input;
  const table = await lutTableOf(props.lut.asset);
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  applyLut(image.data, table);
  context.putImageData(image, 0, 0);
  return canvas;
};
