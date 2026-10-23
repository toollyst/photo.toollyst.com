import { WGSL_HSL } from '../../render/gpu/color';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { hue } from './spec';

/*
 * Worker only. Hue on the GPU (`render.ts`): each color in HSL, its hue
 * turned and saturation scaled (or one hue and saturation for all, to
 * colorize), its lightness moved toward white or black, in floats. A
 * saturation pushed past HSL's 1 is kept (a color past sRGB, in extended
 * sRGB), so lowering it again brings the color back; the 8-bit renderer
 * clips it there.
 */

const HUE: PixelPass = {
  name: 'hue',
  values: ['shifting', 'turn', 'saturate', 'tint', 'strength', 'light'],
  code: /* wgsl */ `
${WGSL_HSL}
fn pixel(color: vec4f) -> vec4f {
  var hsl = hsl_of(color.rgb);
  if (values.shifting == 1.0) {
    hsl.x = fract(hsl.x + values.turn + 1.0);
    hsl.y = hsl.y * values.saturate;
  } else {
    hsl = vec3f(values.tint, values.strength, hsl.z);
  }
  let l = hsl.z;
  hsl.z = select(l * (1.0 + values.light), l + (1.0 - l) * values.light, values.light >= 0.0);
  return vec4f(rgb_of_hsl(hsl), color.a);
}
`,
};

export const gpuHue: GpuRenderer<typeof hue.props> = (
  input,
  props,
  { device },
) => {
  const shifting = props.mode === 'shift';
  if (shifting && !props.shift && !props.saturation && !props.lightness) {
    return input;
  }
  return runPixelPass(device, HUE, input, {
    shifting: shifting ? 1 : 0,
    turn: props.shift / 360,
    saturate: 1 + props.saturation / 100,
    tint: props.color / 360,
    strength: props.strength / 100,
    light: props.lightness / 100,
  });
};
