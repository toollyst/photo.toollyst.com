import { tonesHdr } from '../../adjust/hdr-toning';
import { selfGuidedPicture } from '../../render/gpu/guided';
import { runSumPass } from '../../render/gpu/math/sum';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { hdrToning } from './spec';

/*
 * Worker only. HDR Toning on the GPU (`adjust/hdr-toning.ts`): brightness
 * in stops, its smooth base by the same guided filter, the base shaped
 * round its mean and the detail put back, each pixel scaled in linear
 * light, in floats and unclipped.
 */

/** The darkest brightness counted, in stops below white, and where Shadow and Highlight split the base. */
const WGSL_STOPS = /* wgsl */ `
const FLOOR = -12.0;
const DEEP = -8.0;
fn stops_of(c: vec3f) -> f32 {
  let light = luma_of(vec3f(linear_of(c.r), linear_of(c.g), linear_of(c.b)));
  // Black (and below) counts as the floor, as log2(0) is −∞.
  return select(FLOOR, max(FLOOR, log2(light)), light > 0.0);
}
`;

const STOPS: PixelPass = {
  name: 'hdr stops',
  values: [],
  code: /* wgsl */ `
${WGSL_STOPS}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(vec3f(stops_of(color.rgb)), 1.0);
}
`,
};

const TONED: PixelPass = {
  name: 'hdr toning',
  values: ['middle', 'gamma', 'shadow', 'highlight', 'exposure', 'boost'],
  pictures: ['base'],
  code: /* wgsl */ `
${WGSL_STOPS}
fn pixel(color: vec4f) -> vec4f {
  let stops = stops_of(color.rgb);
  let b = textureLoad(base, here, 0).r;
  // Where the base sits from deep shadow (0) to white (1).
  let t = clamp((b - DEEP) / -DEEP, 0.0, 1.0);
  let shaped = values.middle
    + (b - values.middle) * values.gamma
    + values.shadow * 2.0 * (1.0 - t) * (1.0 - t)
    + values.highlight * t * t
    + values.exposure;
  let moved = shaped + (stops - b) * values.boost;
  let gain = exp2(moved - stops);
  let light = vec3f(linear_of(color.r), linear_of(color.g), linear_of(color.b)) * gain;
  return vec4f(encoded_of(light.r), encoded_of(light.g), encoded_of(light.b), color.a);
}
`,
};

const MEAN = {
  name: 'hdr base sum',
  code: /* wgsl */ `
fn value(color: vec4f) -> vec4f { return vec4f(color.r, 0.0, 0.0, 0.0); }
`,
};

export const gpuHdrToning: GpuRenderer<typeof hdrToning.props> = async (
  input,
  props,
  { device },
) => {
  if (!tonesHdr(props)) return input;
  const { width, height } = input;
  const stops = runPixelPass(device, STOPS, input, {});
  const radius = Math.max(
    1,
    Math.round((props.radius / 100) * Math.min(width, height)),
  );
  const soft = 0.05 + (1 - props.strength / 100);
  const base = selfGuidedPicture(device, stops, radius, soft * soft);
  closePicture(device, stops);
  const [sum] = await runSumPass(device, MEAN, base);
  const out = runPixelPass(
    device,
    TONED,
    input,
    {
      middle: sum / (width * height),
      gamma: props.gamma,
      shadow: props.shadow / 100,
      highlight: props.highlight / 100,
      exposure: props.exposure,
      boost: 1 + props.detail / 100,
    },
    { pictures: { base } },
  );
  closePicture(device, base);
  return out;
};
