import { boxBlurPicture } from '../../render/gpu/blur';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { lightWrap } from './spec';

/*
 * Worker only. Light wrap on the GPU (`filters/composite.ts`'s
 * `lightWrap`): how much of the layer is round each pixel, and the
 * picture under it where it shows, blurred by the same box blurs; then,
 * near the layer's edge, that light screened or laid over it, in floats.
 */

/** How much of the layer each pixel is, in every channel. */
const COVERED: PixelPass = {
  name: 'light wrap covered',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f { return vec4f(color.a); }
`,
};

/** The picture under the layer where it shows (premultiplied by that), and how much shows. */
const SHOWS: PixelPass = {
  name: 'light wrap shows',
  values: [],
  pictures: ['under'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let size = vec2f(textureDimensions(under));
  let at = (vec2f(here) + 0.5) * size / vec2f(textureDimensions(input)) - 0.5;
  let shows = 1.0 - color.a;
  return vec4f(sample_at(under, at).rgb * shows, shows);
}
`,
};

const WRAPPED: PixelPass = {
  name: 'light wrap',
  values: ['amount', 'screen'],
  pictures: ['inside', 'light'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  if (color.a == 0.0) { return color; }
  let spill = textureLoad(light, here, 0);
  if (spill.a < 1e-3) { return color; }
  let edge = clamp(2.0 * (1.0 - textureLoad(inside, here, 0).r), 0.0, 1.0);
  let w = values.amount * edge;
  if (w <= 0.0) { return color; }
  let lit = spill.rgb / spill.a;
  let mixed = select(lit, color.rgb + lit * (1.0 - color.rgb), values.screen == 1.0);
  return vec4f(color.rgb + (mixed - color.rgb) * w, color.a);
}
`,
};

/** Off a layer there is no background to spill: the input as it is. */
export const gpuLightWrap: GpuRenderer<typeof lightWrap.props> = (
  input,
  props,
  { device, under },
) => {
  const short = Math.min(input.width, input.height);
  const reach = (props.width / 100) * short;
  const soften = (props.softness / 100) * short;
  const amount = props.amount / 100;
  if (!under || amount <= 0 || reach <= 0) return input;
  const covered = runPixelPass(device, COVERED, input, {});
  const inside = boxBlurPicture(device, covered, reach / 2);
  if (inside !== covered) closePicture(device, covered);
  const shows = runPixelPass(device, SHOWS, input, {}, { pictures: { under } });
  const light = boxBlurPicture(device, shows, Math.max(soften, reach / 2));
  if (light !== shows) closePicture(device, shows);
  const out = runPixelPass(
    device,
    WRAPPED,
    input,
    { amount, screen: props.mode === 'normal' ? 0 : 1 },
    { pictures: { inside, light } },
  );
  closePicture(device, inside);
  closePicture(device, light);
  return out;
};
