import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { offset } from './spec';

/*
 * Worker only. Offset on the GPU (`filters/displace.ts`'s `offsetPixels`):
 * every pixel moved whole pixels, what is left uncovered wrapped round,
 * repeated from the edge or see-through.
 */

const EDGES: Record<string, number> = { wrap: 0, repeat: 1, transparent: 2 };

const OFFSET: PixelPass = {
  name: 'offset',
  values: ['dx', 'dy', 'edge'],
  code: /* wgsl */ `
fn fold(v: i32, size: i32) -> i32 {
  if (v >= 0 && v < size) { return v; }
  if (values.edge == 0.0) { return ((v % size) + size) % size; }
  if (values.edge == 1.0) { return clamp(v, 0, size - 1); }
  return -1;
}
fn pixel(color: vec4f) -> vec4f {
  let size = vec2i(textureDimensions(input));
  let x = fold(i32(here.x) - i32(values.dx), size.x);
  let y = fold(i32(here.y) - i32(values.dy), size.y);
  if (x < 0 || y < 0) { return vec4f(0.0); }
  return textureLoad(input, vec2u(u32(x), u32(y)), 0);
}
`,
};

export const gpuOffset: GpuRenderer<typeof offset.props> = (
  input,
  props,
  { device },
) => {
  const dx = Math.round((props.horizontal / 100) * input.width);
  const dy = Math.round((props.vertical / 100) * input.height);
  if (!dx && !dy) return input;
  return runPixelPass(device, OFFSET, input, {
    dx,
    dy,
    edge: EDGES[props.edges] ?? 0,
  });
};
