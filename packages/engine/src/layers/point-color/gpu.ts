import { movesColor, pointColorNumbers } from '../../adjust/point-color';
import { WGSL_OKLAB } from '../../render/gpu/color';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { pointColor } from './spec';

/*
 * Worker only. Point Color on the GPU (`adjust/point-color.ts`'s
 * `pointColorMove`): the colors near the picked one, by their distance in
 * Oklab, turned in hue, saturated and lightened, in floats and unclipped.
 * The 8-bit engine bakes the move, clipped and rounded to bytes, into a
 * 33³ table.
 */

const POINT_COLOR: PixelPass = {
  name: 'point color',
  values: [
    'tl',
    'ta',
    'tb',
    'inner',
    'outer',
    'turn',
    'saturation',
    'lightness',
  ],
  code: /* wgsl */ `
${WGSL_OKLAB}
fn pixel(color: vec4f) -> vec4f {
  let lab = oklab_of(vec3f(linear_of(color.r), linear_of(color.g), linear_of(color.b)));
  let apart = (lab - vec3f(values.tl, values.ta, values.tb)) * vec3f(0.5, 1.0, 1.0);
  let w = 1.0 - smoothstep(values.inner, values.outer, length(apart));
  if (w <= 0.0) { return color; }
  let held = length(lab.yz);
  let chroma = held * max(0.0, 1.0 + values.saturation * w);
  // A gray has no hue to turn; WGSL leaves atan2(0, 0) undefined.
  let hue = select(atan2(lab.z, lab.y), 0.0, held == 0.0) + values.turn * w;
  let light = lab.x + values.lightness * 0.25 * w;
  let out = linear_of_oklab(vec3f(light, chroma * cos(hue), chroma * sin(hue)));
  return vec4f(encoded_of(out.r), encoded_of(out.g), encoded_of(out.b), color.a);
}
`,
};

export const gpuPointColor: GpuRenderer<typeof pointColor.props> = (
  input,
  props,
  { device },
) => {
  if (!movesColor(props)) return input;
  const { target, inner, outer, turn, saturation, lightness } =
    pointColorNumbers(props);
  return runPixelPass(device, POINT_COLOR, input, {
    tl: target[0],
    ta: target[1],
    tb: target[2],
    inner,
    outer,
    turn,
    saturation,
    lightness,
  });
};
