import { EXPOSURE_POWER, isNeutralExposure } from '../../adjust/exposure';
import type { PixelPass } from '../../render/gpu/pass';
import { runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { exposure } from './spec';

/*
 * Worker only. Exposure on the GPU (`adjust/exposure.ts` says what it is):
 * in linear light, nothing clipped, so light pushed past white comes back
 * when a later layer brings it down.
 */

const EXPOSURE: PixelPass = {
  name: 'exposure',
  values: ['gain', 'offset', 'power'],
  code: /* wgsl */ `
fn exposed(v: f32) -> f32 {
  let light = signed_pow(v, ${EXPOSURE_POWER}) * values.gain + values.offset;
  return signed_pow(light, values.power);
}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(exposed(color.r), exposed(color.g), exposed(color.b), color.a);
}
`,
};

export const gpuExposure: GpuRenderer<typeof exposure.props> = (
  input,
  props,
  { device },
) =>
  isNeutralExposure(props)
    ? input
    : runPixelPass(device, EXPOSURE, input, {
        gain: 2 ** props.exposure,
        offset: props.offset,
        power: 1 / Math.max(0.01, props.gamma) / EXPOSURE_POWER,
      });
