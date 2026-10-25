import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { filteredPicture } from '../../render/gpu/resample-filter';
import type { applyImage } from './spec';

/*
 * Worker only. Apply Image on the GPU (`render.ts`): the source's channel
 * as a picture the engine blends over the input by the layer's mode, in
 * floats. Gray is Photoshop's (0.3, 0.59, 0.11), unrounded; inverting
 * takes a value from 1, so light past white inverts below black and back.
 */

const CHANNELS: Record<string, number> = {
  rgb: 0,
  red: 1,
  green: 2,
  blue: 3,
  gray: 4,
  alpha: 5,
};

const CHANNEL: PixelPass = {
  name: 'apply image channel',
  values: ['channel', 'invert'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  var rgb = color.rgb;
  var alpha = color.a;
  let k = values.channel;
  if (k == 1.0) {
    rgb = vec3f(color.r);
  } else if (k == 2.0) {
    rgb = vec3f(color.g);
  } else if (k == 3.0) {
    rgb = vec3f(color.b);
  } else if (k == 4.0) {
    rgb = vec3f(dot(color.rgb, vec3f(0.3, 0.59, 0.11)));
  } else if (k == 5.0) {
    rgb = vec3f(color.a);
    alpha = 1.0;
  }
  if (values.invert == 1.0) { rgb = 1.0 - rgb; }
  return vec4f(rgb, alpha);
}
`,
};

export const gpuApplyImage: GpuRenderer<typeof applyImage.props> = (
  input,
  props,
  { device, photo },
) => {
  let source = input;
  if (props.source === 'photo') {
    const picture = props.photos[0] ? photo(props.photos[0]) : null;
    if (!picture) throw new Error('Pick the photo to take the channel from.');
    source = picture;
  }
  // Another photo is stretched to this one, as a canvas's high-quality drawing
  // stretches it (Resize's `SMOOTHING_FILTERS`), its edges held.
  const fitted =
    source.width === input.width && source.height === input.height
      ? source
      : filteredPicture(device, source, input.width, input.height, 'bicubic');
  // A new picture even for the whole RGB: the engine blends it over.
  const out = runPixelPass(device, CHANNEL, fitted, {
    channel: CHANNELS[props.channel] ?? 0,
    invert: props.invert ? 1 : 0,
  });
  if (fitted !== source) closePicture(device, fitted);
  return out;
};
