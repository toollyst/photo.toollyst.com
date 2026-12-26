import { FULL_RECT } from '../../core/geometry';
import { whiteBalance } from '../../core/white-balance';
import { createCanvas } from '../../render/canvas';
import { partPixels } from '../../render/past-edges';
import type { LayerRenderer } from '../define';
import type { balance } from './spec';

export const renderBalance: LayerRenderer<typeof balance.props> = async (
  input,
  { area },
  { beyond },
) => {
  const cut = await partPixels(input, area, beyond);
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  if (cut) whiteBalance(image, FULL_RECT, cut);
  else whiteBalance(image, area);
  context.putImageData(image, 0, 0);
  return canvas;
};
