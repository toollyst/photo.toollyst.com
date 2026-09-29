import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { grain } from './spec';

/** A small seeded random generator (mulberry32), so grain never flickers between renders. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const renderGrain: LayerRenderer<typeof grain.props> = (
  input,
  props,
) => {
  if (props.amount === 0) return input;
  const [noise, noiseContext] = createCanvas(
    Math.ceil(input.width / props.size),
    Math.ceil(input.height / props.size),
  );
  const image = noiseContext.createImageData(noise.width, noise.height);
  const next = random(props.seed);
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
