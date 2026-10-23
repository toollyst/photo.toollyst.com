import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { ntsc } from './spec';

/*
 * Worker only. NTSC Colors on the GPU (`filters/video.ts`'s `ntscColors`):
 * in YIQ, the chroma shrinks where the brightness plus or minus it would
 * pass the signal's limits, its hue and brightness kept, in floats.
 */

const NTSC: PixelPass = {
  name: 'ntsc',
  values: [],
  code: /* wgsl */ `
const HIGH = 1.1;
const LOW = -0.2;
fn pixel(color: vec4f) -> vec4f {
  let c = color.rgb;
  let y = dot(c, vec3f(0.299, 0.587, 0.114));
  let ci = dot(c, vec3f(0.596, -0.274, -0.322));
  let cq = dot(c, vec3f(0.211, -0.523, 0.312));
  let chroma = length(vec2f(ci, cq));
  let room = min(HIGH - y, y - LOW);
  if (chroma <= room || chroma <= 0.0) { return color; }
  let k = max(0.0, room) / chroma;
  let i = ci * k;
  let q = cq * k;
  return vec4f(
    y + 0.956 * i + 0.621 * q,
    y - 0.272 * i - 0.647 * q,
    y - 1.106 * i + 1.703 * q,
    color.a,
  );
}
`,
};

export const gpuNtsc: GpuRenderer<typeof ntsc.props> = (
  input,
  _props,
  { device },
) => runPixelPass(device, NTSC, input, {});
