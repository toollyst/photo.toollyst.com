import { grainNoise } from '../../filters/grain';
import { createCanvas } from '../../render/canvas';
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
  image.data.set(grainNoise(noise.width, noise.height, props));
  noiseContext.putImageData(image, 0, 0);

  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  context.globalCompositeOperation = 'overlay';
  context.globalAlpha = (props.amount / 100) * 0.6;
  context.drawImage(noise, 0, 0, input.width, input.height);
  return canvas;
};
