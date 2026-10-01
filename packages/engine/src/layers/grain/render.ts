import { createCanvas } from '../../render/canvas';
import { seededRandom } from '../../render/random';
import type { LayerRenderer } from '../define';
import type { grain } from './spec';

export const renderGrain: LayerRenderer<typeof grain.props> = (
  input,
  props,
  { scale },
) => {
  if (props.amount === 0) return input;
  // A preview keeps grains at least a pixel wide (or as fine as asked):
  // finer ones would only cost time.
  const size = Math.max(Math.min(1, props.size), props.size * scale);
  const [noise, noiseContext] = createCanvas(
    Math.ceil(input.width / size),
    Math.ceil(input.height / size),
  );
  const image = noiseContext.createImageData(noise.width, noise.height);
  const next = seededRandom(props.seed);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const gray = next() * 255;
    data[i] = props.color ? next() * 255 : gray;
    data[i + 1] = props.color ? next() * 255 : gray;
    data[i + 2] = props.color ? next() * 255 : gray;
    data[i + 3] = 255;
  }
  noiseContext.putImageData(image, 0, 0);

  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  context.globalCompositeOperation = 'overlay';
  context.globalAlpha = (props.amount / 100) * 0.6;
  context.drawImage(noise, 0, 0, input.width, input.height);
  return canvas;
};
