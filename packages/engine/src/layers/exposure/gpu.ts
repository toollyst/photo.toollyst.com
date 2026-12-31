import { isNeutralExposure } from '../../adjust/exposure';
import { type GpuPoint, pointRenderer } from '../../render/gpu/math/fused';
import type { PixelPass } from '../../render/gpu/pass';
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
  let light = linear_of(v) * values.gain + values.offset;
  return encoded_of(signed_pow(light, values.power));
}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(exposed(color.r), exposed(color.g), exposed(color.b), color.a);
}
`,
};

export const exposurePoint: GpuPoint<typeof exposure.props> = (props) =>
  isNeutralExposure(props)
    ? 'same'
    : {
        pass: EXPOSURE,
        values: {
          gain: 2 ** props.exposure,
          offset: props.offset,
          power: 1 / Math.max(0.01, props.gamma),
        },
      };

export const gpuExposure = pointRenderer(exposurePoint);
