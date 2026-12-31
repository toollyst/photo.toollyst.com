import type { Mat3 } from '../../core/color/color-space';
import {
  MATRIX_VALUES,
  matrixValues,
  WGSL_MATRIX,
} from '../../render/gpu/color';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { LOOKS, lookLine, lookMatrix, lookOffset } from './looks';
import type { filter } from './spec';

/*
 * Worker only. A filter look on the GPU (`looks.ts`): its color matrix,
 * offset and tone line per channel, mixed by the amount, in floats. The
 * 8-bit engine truncates the matrix's result to a byte, clips it to 0–255
 * and rounds its tables; here nothing is clipped between them.
 */

const FILTER: PixelPass = {
  name: 'filter',
  values: [
    ...MATRIX_VALUES,
    'or',
    'og',
    'ob',
    'kr',
    'kg',
    'kb',
    'cr',
    'cg',
    'cb',
    'mix',
  ],
  code: /* wgsl */ `
${WGSL_MATRIX}
fn pixel(color: vec4f) -> vec4f {
  // In levels of 255, as the look is made.
  let v = times_matrix(color.rgb * 255.0) + vec3f(values.or, values.og, values.ob);
  let toned = v * vec3f(values.kr, values.kg, values.kb) + vec3f(values.cr, values.cg, values.cb);
  return vec4f(color.rgb + (toned / 255.0 - color.rgb) * values.mix, color.a);
}
`,
};

export const gpuFilter: GpuRenderer<typeof filter.props> = (
  input,
  props,
  { device },
) => {
  const look = LOOKS[props.look];
  if (!look || props.amount === 0) return input;
  const m = lookMatrix(look);
  const [or, og, ob] = lookOffset(look);
  const [[kr, cr], [kg, cg], [kb, cb]] = [0, 1, 2].map((c) =>
    lookLine(look, c),
  );
  return runPixelPass(device, FILTER, input, {
    ...matrixValues(m as unknown as Mat3),
    or,
    og,
    ob,
    kr,
    kg,
    kb,
    cr,
    cg,
    cb,
    mix: props.amount / 100,
  });
};
