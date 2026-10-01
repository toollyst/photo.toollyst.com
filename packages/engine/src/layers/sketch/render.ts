import { blurCanvas } from '../../render/blur';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { sketch } from './spec';

/**
 * The classic pencil sketch: gray, inverted and blurred, then color-dodged
 * over the gray. Flat areas turn white; edges stay as lines.
 */
export const renderSketch: LayerRenderer<typeof sketch.props> = (
  input,
  props,
) => {
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, width, height);
  const data = image.data;
  const gray = new Uint8ClampedArray(width * height);
  const [inverted, invertedContext] = createCanvas(width, height);
  const inv = invertedContext.createImageData(width, height);
  for (let p = 0, i = 0; p < gray.length; p++, i += 4) {
    const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    gray[p] = luma;
    inv.data[i] = inv.data[i + 1] = inv.data[i + 2] = 255 - luma;
    inv.data[i + 3] = 255;
  }
  invertedContext.putImageData(inv, 0, 0);
  const radius = (Math.min(width, height) * props.detail) / 100;
  const blurred = blurCanvas(inverted, radius)
    .getContext('2d')
    ?.getImageData(0, 0, width, height).data;
  if (!blurred) return input;

  const gamma = 1 + (props.darkness / 100) * 2;
  for (let p = 0, i = 0; p < gray.length; p++, i += 4) {
    const b = blurred[i];
    const dodge = b >= 255 ? 255 : Math.min(255, (gray[p] * 255) / (255 - b));
    const line = 255 * (dodge / 255) ** gamma;
    if (props.color) {
      const k = line / 255;
      data[i] = 255 - (255 - data[i]) * (1 - k) * 0.9;
      data[i + 1] = 255 - (255 - data[i + 1]) * (1 - k) * 0.9;
      data[i + 2] = 255 - (255 - data[i + 2]) * (1 - k) * 0.9;
    } else {
      data[i] = data[i + 1] = data[i + 2] = line;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
};
