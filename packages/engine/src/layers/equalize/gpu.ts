import { equalizeLevels } from '../../adjust/tones';
import { type CountPass, runCountPass } from '../../render/gpu/count';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { equalize } from './spec';

/*
 * Worker only. Equalize on the GPU (`adjust/tones.ts`'s `equalizeLevels`):
 * the picture's 8-bit levels counted on the GPU as the 8-bit engine counts
 * them, then each channel through the table that spreads them, read
 * between levels.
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
fn pixel(color: vec4f) -> vec4f {
  return vec4f(
    curve_at(color.r, 0u, 256u),
    curve_at(color.g, 0u, 256u),
    curve_at(color.b, 0u, 256u),
    color.a,
  );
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
