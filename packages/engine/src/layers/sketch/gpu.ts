import { boxBlurPicture } from '../../render/gpu/blur';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { sketch } from './spec';

/*
 * Worker only. The pencil sketch on the GPU (`render.ts`): the gray
 * inverted and blurred, color-dodged over the gray, in floats.
 */

/** The gray, inverted, opaque. */
const INVERTED: PixelPass = {
  name: 'sketch inverted',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(vec3f(1.0 - luma_of(color.rgb)), 1.0);
}
`,
};

const SKETCH: PixelPass = {
  name: 'sketch',
  values: ['gamma', 'color'],
  pictures: ['blurred'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let b = textureLoad(blurred, here, 0).r;
  let gray = luma_of(color.rgb);
  let dodge = select(min(1.0, gray / (1.0 - b)), 1.0, b >= 1.0);
  let line = signed_pow(dodge, values.gamma);
  if (values.color == 1.0) {
    return vec4f(1.0 - (1.0 - color.rgb) * (1.0 - line) * 0.9, color.a);
  }
  return vec4f(vec3f(line), color.a);
}
`,
};

export const gpuSketch: GpuRenderer<typeof sketch.props> = (
  input,
  props,
  { device },
) => {
  const inverted = runPixelPass(device, INVERTED, input, {});
  const blurred = boxBlurPicture(
    device,
    inverted,
    (Math.min(input.width, input.height) * props.detail) / 100,
  );
  if (blurred !== inverted) closePicture(device, inverted);
  const out = runPixelPass(
    device,
    SKETCH,
    input,
    { gamma: 1 + (props.darkness / 100) * 2, color: props.color ? 1 : 0 },
    { pictures: { blurred } },
  );
  closePicture(device, blurred);
  return out;
};
