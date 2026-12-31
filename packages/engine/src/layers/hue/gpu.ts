import { WGSL_HSL } from '../../render/gpu/color';
import { type GpuPoint, pointRenderer } from '../../render/gpu/math/fused';
import type { PixelPass } from '../../render/gpu/pass';
import type { hue } from './spec';

/*
 * Worker only. Hue on the GPU (`render.ts`): each color in HSL, its hue
 * turned and saturation scaled (or one hue and saturation for all, to
 * colorize), its lightness moved toward white or black, in floats. A
 * saturation pushed past HSL's 1 is kept (a color past sRGB, in extended
 * sRGB), so lowering it again brings the color back; the 8-bit renderer
 * clips it there. Past black and white HSL keeps its chroma, so no color
 * is lost or flipped, and raising Lightness never lowers light past white
 * (`color.ts`'s `hueColor`, RT-136).
 */

const HUE: PixelPass = {
  name: 'hue',
  values: ['shifting', 'turn', 'saturate', 'tint', 'strength', 'light'],
  code: /* wgsl */ `
${WGSL_HSL}
fn pixel(color: vec4f) -> vec4f {
  var hcl = hcl_of(color.rgb);
  if (values.shifting == 1.0) {
    hcl.x = fract(hcl.x + values.turn + 1.0);
    hcl.y = hcl.y * values.saturate;
  } else {
    hcl = vec3f(values.tint, values.strength * room_at(hcl.z), hcl.z);
  }
  let c = rgb_of_hcl(hcl);
  let light = values.light;
  if (light == 0.0) { return vec4f(c, color.a); }
  let l = hcl.z;
  let to = select(l * (1.0 + light), l + (1.0 - l) * light, light > 0.0);
  let moved = rgb_of_hcl(vec3f(hcl.x, chroma_at(hcl.y, l, to, 1.0 - abs(light)), to));
  // Raising Lightness never lowers a value, lowering it never raises one.
  return vec4f(select(min(moved, c), max(moved, c), light > 0.0), color.a);
}
`,
};

export const huePoint: GpuPoint<typeof hue.props> = (props) => {
  const shifting = props.mode === 'shift';
  if (shifting && !props.shift && !props.saturation && !props.lightness) {
    return 'same';
  }
  return {
    pass: HUE,
    values: {
      shifting: shifting ? 1 : 0,
      turn: props.shift / 360,
      saturate: 1 + props.saturation / 100,
      tint: props.color / 360,
      strength: props.strength / 100,
      light: props.lightness / 100,
    },
  };
};

export const gpuHue = pointRenderer(huePoint);
