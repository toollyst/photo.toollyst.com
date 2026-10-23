import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { mirror } from './spec';

/*
 * Worker only. Mirror on the GPU (`render.ts`): the kept half (or
 * quarter) reflected whole pixels onto the rest; on an odd side the middle
 * row or column stays.
 */

/** Which sides are reflected: across, down (1 the far half takes the near one, −1 the other way). */
const SIDES: Record<string, [number, number]> = {
  left: [1, 0],
  right: [-1, 0],
  top: [0, 1],
  bottom: [0, -1],
  quad: [1, 1],
};

const MIRROR: PixelPass = {
  name: 'mirror',
  values: ['across', 'down'],
  code: /* wgsl */ `
fn flipped(at: u32, size: u32, side: f32) -> u32 {
  let half = size / 2u;
  if ((side > 0.0 && at >= size - half) || (side < 0.0 && at < half)) {
    return size - 1u - at;
  }
  return at;
}
fn pixel(color: vec4f) -> vec4f {
  let size = textureDimensions(input);
  var x = flipped(here.x, size.x, values.across);
  var y = flipped(here.y, size.y, values.down);
  // Into all four: the quarters beside and below the kept one only.
  if (values.across > 0.0 && values.down > 0.0) {
    let half = size / 2u;
    let far = size - half;
    if (here.x < far.x && here.y < far.y) { return color; }
    if (here.x >= half.x && here.x < far.x) { return color; }
    if (here.y >= half.y && here.y < far.y) { return color; }
  }
  return textureLoad(input, vec2u(x, y), 0);
}
`,
};

export const gpuMirror: GpuRenderer<typeof mirror.props> = (
  input,
  props,
  { device },
) => {
  const [across, down] = SIDES[props.keep] ?? [0, 0];
  if (!across && !down) return input;
  return runPixelPass(device, MIRROR, input, { across, down });
};
