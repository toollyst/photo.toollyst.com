import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { denoisePixels } from './model';
import type { denoise } from './spec';

/**
 * The picture with its noise taken out by the model, mixed with the picture
 * as it was by `strength`. In a quick preview the model sees the smaller
 * copy: its noise is already averaged down there, and the model takes out
 * what is left, so the preview shows the clean picture the full size gives,
 * only smaller (see `denoisePixels`).
 */
export const renderDenoise: LayerRenderer<typeof denoise.props> = async (
  input,
  props,
  context,
) => {
  const amount = props.strength / 100;
  if (amount <= 0) return input;
  const { width, height } = input;
  const [canvas, canvasContext] = createCanvas(width, height);
  canvasContext.drawImage(input, 0, 0);
  const picture = canvasContext.getImageData(0, 0, width, height);
  const clean = await denoisePixels(
    { width, height, data: picture.data },
    context.status,
  );
  const data = picture.data;
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      data[i + c] += (clean.data[i + c] - data[i + c]) * amount;
    }
  }
  canvasContext.putImageData(picture, 0, 0);
  return canvas;
};
