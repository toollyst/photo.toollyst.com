import { grainLevels } from '../../filters/grain';
import { blendPictures } from '../../render/gpu/blend';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, pictureOfFloats } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { grain } from './spec';

/*
 * Worker only. Film grain on the GPU (`render.ts`): the same seeded noise,
 * one value a grain, in floats, read between grains at the picture's size
 * and laid over it in Overlay.
 */

/** The noise at the picture's size, read between grains as a canvas scales it. */
const GROWN: PixelPass = {
  name: 'grain grown',
  values: ['kx', 'ky'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return sample_at(input, (vec2f(here) + 0.5) * vec2f(values.kx, values.ky) - 0.5);
}
`,
};

export const gpuGrain: GpuRenderer<typeof grain.props> = (
  input,
  props,
  { device, scale },
) => {
  if (props.amount === 0) return input;
  const { width, height } = input;
  // A preview keeps grains at least a pixel wide (or as fine as asked).
  const size = Math.max(Math.min(1, props.size), props.size * scale);
  const w = Math.ceil(width / size);
  const h = Math.ceil(height / size);
  const noise = pictureOfFloats(device, w, h, grainLevels(w, h, props));
  const grown = runPixelPass(
    device,
    GROWN,
    noise,
    { kx: w / width, ky: h / height },
    { width, height },
  );
  closePicture(device, noise);
  const out = blendPictures(
    device,
    input,
    grown,
    props.amount * 0.6,
    'overlay',
  );
  closePicture(device, grown);
  return out;
};
