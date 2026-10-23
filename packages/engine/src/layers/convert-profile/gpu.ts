import type { Intent } from '../../color/icc';
import type { RgbSpaceId } from '../../color/profiles';
import {
  MATRIX_VALUES,
  matrixValues,
  WGSL_MATRIX,
} from '../../render/gpu/color';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { rgbConversion } from './linear';
import type { convertProfile } from './spec';

/*
 * Worker only. Convert to Profile on the GPU (`linear.ts`): sRGB's curve
 * undone, the conversion's matrix on the light, the space's curve, in
 * floats and unclipped (the 8-bit engine bakes the profiles' conversion,
 * clipped to the space, into a 33³ table).
 */

const CONVERT: PixelPass = {
  name: 'convert profile',
  values: [...MATRIX_VALUES, 'gamma'],
  code: /* wgsl */ `
${WGSL_MATRIX}
fn curve_of(v: f32) -> f32 {
  if (values.gamma == 0.0) { return encoded_of(v); }
  return signed_pow(v, values.gamma);
}
fn pixel(color: vec4f) -> vec4f {
  let light = times_matrix(vec3f(linear_of(color.r), linear_of(color.g), linear_of(color.b)));
  return vec4f(curve_of(light.r), curve_of(light.g), curve_of(light.b), color.a);
}
`,
};

export const gpuConvertProfile: GpuRenderer<typeof convertProfile.props> = (
  input,
  props,
  { device },
) => {
  if (props.space === 'srgb') return input;
  const { matrix, gamma } = rgbConversion(
    props.space as RgbSpaceId,
    props.intent as Intent,
  );
  return runPixelPass(device, CONVERT, input, {
    ...matrixValues(matrix),
    gamma: gamma ?? 0,
  });
};
