import type { Mat3 } from '../../core/color/color-space';
import {
  MATRIX_VALUES,
  matrixValues,
  WGSL_MATRIX,
} from '../../render/gpu/color';
import { type GpuPoint, pointRenderer } from '../../render/gpu/math/fused';
import type { PixelPass } from '../../render/gpu/pass';
import { type channelMixer, MIX_OUTPUTS, MIX_SOURCES } from './spec';

/*
 * Worker only. Channel Mixer on the GPU (`adjust/channels.ts`'s
 * `channelMixer`): each output channel a sum of the input channels and a
 * constant, on the stored values or (`linear`) on the light itself.
 */

const MIXER: PixelPass = {
  name: 'channel mixer',
  values: [...MATRIX_VALUES, 'k0', 'k1', 'k2', 'linear'],
  code: /* wgsl */ `
${WGSL_MATRIX}
fn pixel(color: vec4f) -> vec4f {
  let linear = values.linear > 0.5;
  var c = color.rgb;
  if (linear) { c = vec3f(linear_of(c.r), linear_of(c.g), linear_of(c.b)); }
  var out = times_matrix(c) + vec3f(values.k0, values.k1, values.k2);
  if (linear) { out = vec3f(encoded_of(out.r), encoded_of(out.g), encoded_of(out.b)); }
  return vec4f(out, color.a);
}
`,
};

export const channelMixerPoint: GpuPoint<typeof channelMixer.props> = (
  props,
) => {
  // Monochrome: one gray from the red row, as Photoshop's.
  const rows = props.monochrome
    ? [MIX_OUTPUTS[0], MIX_OUTPUTS[0], MIX_OUTPUTS[0]]
    : MIX_OUTPUTS;
  const share = (output: (typeof MIX_OUTPUTS)[number], source: number) =>
    props[`${output.id}${MIX_SOURCES[source].id}`] / 100;
  const matrix = rows.flatMap((row) => [0, 1, 2].map((s) => share(row, s)));
  const constants = rows.map((row) => share(row, 3));
  const unchanged =
    matrix.every((v, i) => v === (i % 4 === 0 ? 1 : 0)) &&
    constants.every((v) => v === 0);
  if (unchanged) return 'same';
  return {
    pass: MIXER,
    values: {
      ...matrixValues(matrix as unknown as Mat3),
      k0: constants[0],
      k1: constants[1],
      k2: constants[2],
      linear: props.linear ? 1 : 0,
    },
  };
};

export const gpuChannelMixer = pointRenderer(channelMixerPoint);
