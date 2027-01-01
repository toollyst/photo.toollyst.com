import { movesColor, pointColorNumbers } from '../../adjust/point-color';
import { WGSL_OKLAB } from '../../render/gpu/color';
import { WGSL_TRIG } from '../../render/gpu/math/trig';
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
    'variance',
  ],
  code: /* wgsl */ `
${WGSL_OKLAB}
${WGSL_TRIG}
fn pixel(color: vec4f) -> vec4f {
  var lab = oklab_of(vec3f(linear_of(color.r), linear_of(color.g), linear_of(color.b)));
  let apart = (lab - vec3f(values.tl, values.ta, values.tb)) * vec3f(0.5, 1.0, 1.0);
  let w = 1.0 - smoothstep(values.inner, values.outer, length(apart));
  if (w <= 0.0) { return color; }
  // Nearer the picked one, or farther from it, first.
  if (values.variance != 0.0) {
    let picked = vec2f(values.ta, values.tb);
    let near = picked + (lab.yz - picked) * (1.0 + values.variance * w);
    lab = vec3f(lab.x, near);
  }
  let held = length(lab.yz);
  let chroma = held * max(0.0, 1.0 + values.saturation * w);
  // Its hue turned: (a, b) at chroma 1, turned. A gray has no hue to turn.
  let hue = select(lab.yz / held, vec2f(1.0, 0.0), held == 0.0);
  let turn = sin_cos_turns(values.turn * w);
  let ab = chroma * vec2f(hue.x * turn.y - hue.y * turn.x, hue.x * turn.x + hue.y * turn.y);
  let light = lab.x + values.lightness * 0.25 * w;
  let out = linear_of_oklab(vec3f(light, ab));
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
  const { target, inner, outer, turn, saturation, lightness, variance } =
    pointColorNumbers(props);
  return runPixelPass(device, POINT_COLOR, input, {
    tl: target[0],
    ta: target[1],
    tb: target[2],
    inner,
    outer,
    // In turns: a whole circle is 1.
    turn: turn / (2 * Math.PI),
    saturation,
    lightness,
    variance,
  });
};
