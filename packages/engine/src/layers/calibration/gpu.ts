import {
  calibrationMatrix,
  isNeutralCalibration,
  shadowsTintOf,
} from '../../core/calibration';
import {
  MATRIX_VALUES,
  matrixValues,
  WGSL_MATRIX,
} from '../../render/gpu/color';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { calibration } from './spec';

/*
 * Worker only. Calibration on the GPU (`core/calibration.ts`'s
 * `calibratePixels`): the primaries' matrix in linear light, then the
 * green–magenta tint, most in the darkest shadows.
 */

const CALIBRATION: PixelPass = {
  name: 'calibration',
  values: [...MATRIX_VALUES, 'tint'],
  code: /* wgsl */ `
${WGSL_MATRIX}
fn pixel(color: vec4f) -> vec4f {
  var light = times_matrix(vec3f(linear_of(color.r), linear_of(color.g), linear_of(color.b)));
  if (values.tint != 0.0) {
    let y = max(0.0, dot(light, vec3f(0.2126729, 0.7151522, 0.072175)));
    let shadow = pow(1.0 - pow(y, 1.0 / 3.0), 2.0);
    let amount = values.tint * shadow;
    light *= vec3f(exp(amount / 2.0), exp(-amount), exp(amount / 2.0));
  }
  return vec4f(encoded_of(light.r), encoded_of(light.g), encoded_of(light.b), color.a);
}
`,
};

export const gpuCalibration: GpuRenderer<typeof calibration.props> = (
  input,
  props,
  { device },
) =>
  isNeutralCalibration(props)
    ? input
    : runPixelPass(device, CALIBRATION, input, {
        ...matrixValues(calibrationMatrix(props)),
        tint: shadowsTintOf(props),
      });
