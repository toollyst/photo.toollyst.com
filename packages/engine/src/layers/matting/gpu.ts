import { type PixelTest, testedBoxesOf } from '../../render/gpu/bounds';
import {
  DEFRINGE_CLEAR,
  defringedPicture,
} from '../../render/gpu/decontaminate';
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

/**
 * Clear to Defringe: alpha under half a level, as `defringedPicture`
 * reads it. A picture with none has no edge to clean: every pixel is
 * fully shown in its mask and keeps its color.
 */
const CLEAR: PixelTest = {
  name: 'matting: clear',
  code: /* wgsl */ `
fn test(c: vec4f, at: vec2u) -> u32 {
  return select(0u, 2u, c.a < values.x);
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
  const { sure } = await testedBoxesOf(device, input, CLEAR, [DEFRINGE_CLEAR]);
  if (!sure) return input;
  return defringedPicture(device, input, props.width * scale);
};
