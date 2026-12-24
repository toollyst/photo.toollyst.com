import { defringedPicture } from '../../render/gpu/decontaminate';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { matting } from './spec';

/*
 * Worker only. Layer › Matting on the GPU (`filters/matting.ts`), in
 * floats: Defringe (`defringedPicture`), or the black or white a partly
 * clear pixel was mixed with taken back out. Nothing is clipped: a color
 * taken back from light past white stays past it.
 */

/** Remove Black or White Matte: each partly clear pixel without the matte (0 or 1) mixed in. */
const REMOVE_MATTE: PixelPass = {
  name: 'matting: remove matte',
  values: ['matte'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let a = color.a;
  if (a <= 0.0 || a >= 1.0) { return color; }
  return vec4f((color.rgb - values.matte * (1.0 - a)) / a, a);
}
`,
};

/* Defringe's width is in the picture's pixels: scaled for a preview. */
export const gpuMatting: GpuRenderer<typeof matting.props> = async (
  input,
  props,
  { device, scale },
) => {
  if (props.method !== 'defringe') {
    return runPixelPass(device, REMOVE_MATTE, input, {
      matte: props.method === 'white' ? 1 : 0,
    });
  }
  return defringedPicture(device, input, props.width * scale);
};
