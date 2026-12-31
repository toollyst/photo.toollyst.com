import { vignetteRing } from '../../adjust/vignette';
import { type GpuPoint, pointRenderer } from '../../render/gpu/math/fused';
import type { PixelPass } from '../../render/gpu/pass';
import type { vignette } from './spec';

/*
 * Worker only. The vignette on the GPU (`adjust/vignette.ts`): the same
 * ring decides how far each pixel is reached; Paint Overlay lays black or
 * white over it there, Highlight and Color priority move its light by
 * stops in linear light, in floats.
 */

const STYLES: Record<string, number> = { paint: 0, highlight: 1, color: 2 };

const VIGNETTE: PixelPass = {
  name: 'vignette',
  values: ['style', 'sx', 'sy', 'start', 'end', 'strength', 'darken', 'keep'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let center = vec2f(textureDimensions(input)) / 2.0;
  let d = (vec2f(here) + 0.5 - center) / vec2f(values.sx, values.sy);
  let reach = clamp((length(d) - values.start) / (values.end - values.start), 0.0, 1.0);
  if (values.style == 0.0) {
    // Black or white, more of it further out, over the picture.
    let k = reach * values.strength;
    let paint = vec3f(select(1.0, 0.0, values.darken == 1.0));
    let a = k + color.a * (1.0 - k);
    if (a <= 0.0) { return vec4f(0.0); }
    return vec4f((paint * k + color.rgb * color.a * (1.0 - k)) / a, a);
  }
  if (reach == 0.0) { return color; }
  let light = vec3f(linear_of(color.r), linear_of(color.g), linear_of(color.b));
  var weight = reach * values.strength;
  if (values.keep > 0.0) {
    // Smoothstep of the brightness from mid-gray up to white.
    let l = clamp((luma_of(light) - 0.18) / 0.82, 0.0, 1.0);
    weight *= 1.0 - values.keep * l * l * (3.0 - 2.0 * l);
  }
  var factor = exp2(select(3.0, -3.0, values.darken == 1.0) * weight);
  if (values.style == 2.0 && values.darken == 0.0) {
    let most = max(light.r, max(light.g, light.b));
    if (most > 0.0) { factor = min(factor, max(1.0, 1.0 / most)); }
  }
  let out = light * factor;
  return vec4f(encoded_of(out.r), encoded_of(out.g), encoded_of(out.b), color.a);
}
`,
};

export const vignettePoint: GpuPoint<typeof vignette.props> = (
  props,
  { width, height },
) => {
  if (props.amount === 0) return 'same';
  const { sx, sy, start, end } = vignetteRing(width, height, props);
  const darken = props.amount > 0;
  return {
    pass: VIGNETTE,
    values: {
      style: STYLES[props.style] ?? 0,
      sx,
      sy,
      start,
      end,
      strength: Math.abs(props.amount) / 100,
      darken: darken ? 1 : 0,
      keep: darken && props.style !== 'paint' ? props.highlights / 100 : 0,
    },
  };
};

export const gpuVignette = pointRenderer(vignettePoint);
