import { blurPicture } from '../../render/gpu/blur';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { highPass } from './spec';

/*
 * Worker only. High pass on the GPU (`filters/stylize.ts`'s `highPass`):
 * the picture less its blur, on middle gray (128 of 255), nothing
 * clipped; the blur on premultiplied color, as the Blur layer's.
 */

const HIGH_PASS: PixelPass = {
  name: 'high pass',
  values: [],
  pictures: ['blurred'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let soft = textureLoad(blurred, here, 0);
  return vec4f(128.0 / 255.0 + color.rgb - soft.rgb, color.a);
}
`,
};

export const gpuHighPass: GpuRenderer<typeof highPass.props> = (
  input,
  props,
  { device, scale },
) => {
  const blurred = blurPicture(
    device,
    input,
    Math.max(0.3, props.radius * scale),
  );
  const out = runPixelPass(
    device,
    HIGH_PASS,
    input,
    {},
    {
      pictures: { blurred },
    },
  );
  if (blurred !== input) closePicture(device, blurred);
  return out;
};
