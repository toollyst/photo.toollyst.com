import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { deinterlace } from './spec';

/*
 * Worker only. De-Interlace on the GPU (`filters/video.ts`'s
 * `deinterlace`): the dropped field's lines made again from the line
 * above (the one below for the first), or as the mean of the lines either
 * side, unrounded.
 */

const DEINTERLACE: PixelPass = {
  name: 'deinterlace',
  values: ['first', 'mean'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let y = i32(here.y);
  let last = i32(textureDimensions(input).y) - 1;
  // Lines counted from 1: odd lines are rows 0, 2 …
  if ((y - i32(values.first)) % 2 != 0 || last == 0) { return color; }
  let above = select(y + 1, y - 1, y >= 1);
  let below = select(y - 1, y + 1, y + 1 <= last);
  let x = i32(here.x);
  let a = textureLoad(input, vec2i(x, above), 0);
  if (values.mean == 0.0) { return a; }
  return (a + textureLoad(input, vec2i(x, below), 0)) / 2.0;
}
`,
};

export const gpuDeinterlace: GpuRenderer<typeof deinterlace.props> = (
  input,
  props,
  { device },
) =>
  runPixelPass(device, DEINTERLACE, input, {
    first: props.field === 'odd' ? 0 : 1,
    mean: props.fill === 'duplication' ? 0 : 1,
  });
