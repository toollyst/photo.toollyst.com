import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { threshold } from './spec';

/*
 * Worker only. Threshold on the GPU (`adjust/tones.ts`'s `threshold`):
 * white where Photoshop's gray is the level or more, black elsewhere.
 */

const THRESHOLD: PixelPass = {
  name: 'threshold',
  values: ['level'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  // In levels of 255, as the level is. A gray of whole levels lands on a
  // thousandth; the slack keeps one exactly on the level from falling
  // short by float rounding.
  let v = select(0.0, 1.0, gray601_of(color.rgb * 255.0) >= values.level - 0.0002);
  return vec4f(v, v, v, color.a);
}
`,
};

export const gpuThreshold: GpuRenderer<typeof threshold.props> = (
  input,
  props,
  { device },
) => runPixelPass(device, THRESHOLD, input, { level: props.level });
