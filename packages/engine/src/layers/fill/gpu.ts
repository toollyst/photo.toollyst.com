import { paintStopValues } from '../../core/paint/paint-geometry';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { fill } from './spec';

/*
 * Worker only. A color fill on the GPU (`render.ts`): the color, and how
 * much of it shows, everywhere; the engine lays it over the picture as an
 * overlay.
 */

const FILL: PixelPass = {
  name: 'fill',
  values: ['r', 'g', 'b', 'a'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(values.r, values.g, values.b, values.a);
}
`,
};

export const gpuFill: GpuRenderer<typeof fill.props> = (
  input,
  props,
  { device },
) => {
  // The color as a gradient's one stop reads it: `#rrggbb`, `#rrggbbaa`
  // or `transparent`, straight RGBA 0–1.
  const [, r, g, b, a] = paintStopValues([{ at: 0, color: props.color }]);
  return runPixelPass(device, FILL, input, { r, g, b, a });
};
