import { equalizeLevels } from '../../adjust/tones';
import { type CountPass, runCountPass } from '../../render/gpu/math/count';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { equalize } from './spec';

/*
 * Worker only. Equalize on the GPU (`adjust/tones.ts`'s `equalizeLevels`):
 * the picture's 8-bit levels counted on the GPU as the 8-bit engine counts
 * them, then each channel through the table that spreads them, read
 * between levels, and past white and below black straight on from its
 * ends (`equalizedOf`).
 */

/** Each level over red, green and blue together, transparent pixels left out. */
const LEVELS: CountPass = {
  name: 'equalize levels',
  bins: 256,
  code: /* wgsl */ `
fn count(color: vec4f) {
  if (byte_of(color.a) == 0u) { return; }
  tally(byte_of(color.r));
  tally(byte_of(color.g));
  tally(byte_of(color.b));
}
`,
};

const EQUALIZE: PixelPass = {
  name: 'equalize',
  values: [],
  table: true,
  code: /* wgsl */ `
// tones.ts's equalizedOf: past white and below black, straight on from
// the table's end.
fn equalized(v: f32) -> f32 {
  if (v > 1.0) { return table[255] + (v - 1.0); }
  if (v < 0.0) { return table[0] + v; }
  return curve_at(v, 0u, 256u);
}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(equalized(color.r), equalized(color.g), equalized(color.b), color.a);
}
`,
};

export const gpuEqualize: GpuRenderer<typeof equalize.props> = async (
  input,
  props,
  { device },
) => {
  if (props.amount <= 0) return input;
  const counts = await runCountPass(device, LEVELS, input);
  const levels = equalizeLevels(counts, props.amount / 100);
  if (!levels) return input;
  return runPixelPass(
    device,
    EQUALIZE,
    input,
    {},
    Float32Array.from(levels, (v) => v / 255),
  );
};
