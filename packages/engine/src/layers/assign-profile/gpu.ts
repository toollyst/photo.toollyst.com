import type { RgbSpaceId } from '../../color/profiles';
import {
  MATRIX_VALUES,
  matrixValues,
  WGSL_MATRIX,
} from '../../render/gpu/color';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { gpuConvertProfile } from '../convert-profile/gpu';
import { profileReading } from './reading';
import type { assignProfile } from './spec';

/*
 * Worker only. Assign Profile on the GPU (`reading.ts`): the numbers the
 * file had, as Convert to Profile makes them, then the space's curve
 * undone, its primaries to sRGB's and sRGB's curve, in floats and
 * unclipped.
 */

const READ: PixelPass = {
  name: 'assign profile',
  values: [...MATRIX_VALUES, 'gamma'],
  code: /* wgsl */ `
${WGSL_MATRIX}
fn light_of(v: f32) -> f32 {
  if (values.gamma == 0.0) { return linear_of(v); }
  return signed_pow(v, values.gamma);
}
fn pixel(color: vec4f) -> vec4f {
  let light = times_matrix(vec3f(light_of(color.r), light_of(color.g), light_of(color.b)));
  return vec4f(encoded_of(light.r), encoded_of(light.g), encoded_of(light.b), color.a);
}
`,
};

export const gpuAssignProfile: GpuRenderer<typeof assignProfile.props> = async (
  input,
  props,
  context,
) => {
  if (props.space === props.was) return input;
  const { matrix, gamma } = profileReading(
    props.space as RgbSpaceId,
    props.was as RgbSpaceId,
  );
  const numbers = await gpuConvertProfile(
    input,
    { space: props.was, intent: 'relative', blackPoint: true },
    context,
  );
  const made = runPixelPass(context.device, READ, numbers, {
    ...matrixValues(matrix),
    gamma: gamma ?? 0,
  });
  if (numbers !== input) closePicture(context.device, numbers);
  return made;
};
