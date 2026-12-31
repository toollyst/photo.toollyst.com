import { SPECKLE_EDGE } from '../../filters/stylize';
import { rankPicture } from '../../render/gpu/math/rank';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { median } from './spec';

/*
 * Worker only. Median, Dust & Scratches, Despeckle, Minimum and Maximum on
 * the GPU (`filters/stylize.ts`): each channel's rank in the square round
 * each pixel; Dust & Scratches takes the median only where a pixel is
 * further from it than the threshold, Despeckle a 3 × 3 median only away
 * from edges.
 */

const RANKS: Record<string, number> = { median: 0.5, minimum: 0, maximum: 1 };

/** Where the channels differ from the median by more than the threshold, the median. */
const DUST: PixelPass = {
  name: 'dust and scratches',
  values: ['threshold'],
  pictures: ['middle'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let m = textureLoad(middle, here, 0);
  let apart = abs(color.rgb - m.rgb) * 255.0;
  // In levels of 255, as the threshold is; the slack keeps whole levels
  // on the threshold from passing it by float rounding.
  if (apart.r + apart.g + apart.b > values.threshold * 3.0 + 0.001) {
    return vec4f(m.rgb, color.a);
  }
  return color;
}
`,
};

/** Sobel's steepness of Photoshop's gray, in levels; the median where it is gentle. */
const DESPECKLE: PixelPass = {
  name: 'despeckle',
  values: ['edge'],
  pictures: ['middle'],
  code: /* wgsl */ `
fn gray(dx: i32, dy: i32) -> f32 {
  return gray601_of(load_at(input, vec2i(here) + vec2i(dx, dy)).rgb * 255.0);
}
fn pixel(color: vec4f) -> vec4f {
  let gx = gray(1, -1) + 2.0 * gray(1, 0) + gray(1, 1)
    - gray(-1, -1) - 2.0 * gray(-1, 0) - gray(-1, 1);
  let gy = gray(-1, 1) + 2.0 * gray(0, 1) + gray(1, 1)
    - gray(-1, -1) - 2.0 * gray(0, -1) - gray(1, -1);
  // Sobel's sum is four steps wide.
  if (length(vec2f(gx, gy)) / 4.0 > values.edge) { return color; }
  return vec4f(textureLoad(middle, here, 0).rgb, color.a);
}
`,
};

export const gpuMedian: GpuRenderer<typeof median.props> = async (
  input,
  props,
  { device, scale },
) => {
  if (props.method === 'despeckle') {
    const middle = await rankPicture(device, input, 1, 0.5);
    const out = runPixelPass(
      device,
      DESPECKLE,
      input,
      { edge: SPECKLE_EDGE },
      { pictures: { middle } },
    );
    closePicture(device, middle);
    return out;
  }
  const radius = Math.max(1, props.radius * scale);
  if (props.method === 'dust') {
    const middle = await rankPicture(device, input, radius, 0.5);
    const out = runPixelPass(
      device,
      DUST,
      input,
      { threshold: props.threshold },
      { pictures: { middle } },
    );
    closePicture(device, middle);
    return out;
  }
  return rankPicture(device, input, radius, RANKS[props.method] ?? 0.5);
};
