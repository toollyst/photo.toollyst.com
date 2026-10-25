import { readKernel } from '../../filters/displace';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { custom } from './spec';

/*
 * Worker only. Photoshop's Custom filter on the GPU (`filters/displace.ts`'s
 * `convolve`): each channel the kernel's weighted sum of the pixels round
 * it (edges held), divided by the scale, plus the offset (levels of 255),
 * on straight color, its alpha kept; nothing clipped. One pass, the
 * kernel (3 × 3 or 5 × 5) its table.
 */

const CUSTOM: PixelPass = {
  name: 'custom filter',
  values: ['side', 'divide', 'offset'],
  table: true,
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let side = i32(values.side);
  let r = (side - 1) / 2;
  var total = vec3f(0.0);
  for (var j = -r; j <= r; j++) {
    for (var i = -r; i <= r; i++) {
      let weight = table[u32((j + r) * side + i + r)];
      total += weight * load_at(input, vec2i(here) + vec2i(i, j)).rgb;
    }
  }
  return vec4f(total / values.divide + values.offset / 255.0, color.a);
}
`,
};

export const gpuCustom: GpuRenderer<typeof custom.props> = (
  input,
  props,
  { device },
) => {
  const kernel = readKernel(props.kernel);
  if (!kernel) return input;
  return runPixelPass(
    device,
    CUSTOM,
    input,
    {
      side: Math.round(Math.sqrt(kernel.length)),
      divide: props.scale || 1,
      offset: props.offset,
    },
    { table: Float32Array.from(kernel) },
  );
};
