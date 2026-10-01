import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { duotone } from './spec';

const rgb = (hex: string) =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

export const renderDuotone: LayerRenderer<typeof duotone.props> = (
  input,
  props,
) => {
  const dark = rgb(props.shadows);
  const light = rgb(props.highlights);
  const c = props.contrast * 2.55;
  const factor = (259 * (c + 255)) / (255 * (259 - c));
  const ramp = new Uint8ClampedArray(256 * 3);
  for (let v = 0; v < 256; v++) {
    const t = Math.min(1, Math.max(0, (factor * (v - 128) + 128) / 255));
    for (let ch = 0; ch < 3; ch++) {
      ramp[v * 3 + ch] = dark[ch] + (light[ch] - dark[ch]) * t;
    }
  }
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const luma =
      (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) | 0;
    data[i] = ramp[luma * 3];
    data[i + 1] = ramp[luma * 3 + 1];
    data[i + 2] = ramp[luma * 3 + 2];
  }
  context.putImageData(image, 0, 0);
  return canvas;
};
