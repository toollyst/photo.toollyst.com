import {
  PROFILE_CONSTANTS,
  type Profile,
  profileLook,
} from '../../adjust/profile';
import { WGSL_OKLAB } from '../../render/gpu/color';
import { type GpuPoint, pointRenderer } from '../../render/gpu/math/fused';
import { WGSL_TRIG } from '../../render/gpu/math/trig';
import type { PixelPass } from '../../render/gpu/pass';
import { adjustNumbers, slidersMove } from './sliders';
import type { adjust } from './spec';

/*
 * Worker only. Adjust on the GPU (`render.ts`): the profile's look worked
 * out for each pixel in Oklab (`adjust/profile.ts`, where the 8-bit engine
 * reads a 17-point table of it), then the sliders (`sliders.ts`). Nothing
 * is clipped between them: saturation works on the colors the light
 * sliders made, brighter than white or not.
 */

const { PIVOT, COLORFUL } = PROFILE_CONSTANTS;

/** Table: the profile's hue changes, `at`, `width`, `chroma`, `light`, `turn` each. */
const ADJUST: PixelPass = {
  name: 'adjust',
  values: [
    'profiled',
    'contrastOfLook',
    'chromaOfLook',
    'muted',
    'mono',
    'hues',
    'sliders',
    'gain',
    'lift',
    'contrast',
    'shift0',
    'shift1',
    'shift2',
    'saturation',
    'vibrance',
  ],
  table: true,
  code: /* wgsl */ `
${WGSL_OKLAB}
${WGSL_TRIG}
// profile.ts's hueWeight: 0 far from \`at\`, 1 on it, smoothly in between.
fn hue_weight(hue: f32, at: f32, width: f32) -> f32 {
  let d = abs(((((hue - at) % 360.0) + 540.0) % 360.0) - 180.0);
  return select(0.5 * (1.0 + sin_cos_turns(0.5 * d / width).y), 0.0, d >= width);
}
// profile.ts's lookOf, on sRGB values.
fn look(c: vec3f) -> vec3f {
  let lab = oklab_of(vec3f(linear_of(c.r), linear_of(c.g), linear_of(c.b)));
  var lightness = lab.x;
  let chroma = length(lab.yz);
  var hue = select(degrees(precise_atan2(lab.z, lab.y)), 0.0, chroma == 0.0);
  // How far the hues turn it, in degrees.
  var turned = 0.0;
  var gain = values.chromaOfLook * (1.0 + values.muted * max(0.0, 1.0 - chroma / 0.25));
  let colorful = min(1.0, chroma / ${COLORFUL});
  for (var i = 0u; i < u32(values.hues); i++) {
    let w = hue_weight(hue, table[i * 5u], table[i * 5u + 1u]);
    if (w == 0.0) { continue; }
    if (values.mono < 0.5) { gain *= max(0.0, 1.0 + table[i * 5u + 2u] * w); }
    lightness += table[i * 5u + 3u] * w * colorful;
    hue += table[i * 5u + 4u] * w;
    turned += table[i * 5u + 4u] * w;
  }
  // Within black and white, as the 8-bit look holds it; light already past them stays.
  lightness = clamp(lightness, min(0.0, lab.x), max(1.0, lab.x));
  let held = saturate(lightness);
  lightness += 4.0 * values.contrastOfLook * held * (1.0 - held) * (held - ${PIVOT});
  // (a, b) at chroma 1, turned.
  let unit = select(lab.yz / chroma, vec2f(1.0, 0.0), chroma == 0.0);
  let turn = sin_cos_turns(turned / 360.0);
  let ab = vec2f(unit.x * turn.y - unit.y * turn.x, unit.x * turn.x + unit.y * turn.y);
  let light = linear_of_oklab(vec3f(lightness, chroma * gain * ab));
  return vec3f(encoded_of(light.r), encoded_of(light.g), encoded_of(light.b));
}
fn pixel(color: vec4f) -> vec4f {
  var c = color.rgb;
  // The profile first: the sliders work on its look, as in Lightroom.
  if (values.profiled > 0.5) { c = look(c); }
  if (values.sliders < 0.5) { return vec4f(c, color.a); }
  let middle = 128.0 / 255.0;
  let shift = vec3f(values.shift0, values.shift1, values.shift2);
  c = values.contrast * (c * values.gain + values.lift - middle) + middle + shift;
  if (values.saturation != 1.0 || values.vibrance != 0.0) {
    // slidColor: vibrance spares none from a spread of 1 on (RT-137).
    let spread = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    let factor = values.saturation * (1.0 + values.vibrance * max(0.0, 1.0 - spread));
    let luma = luma_of(c);
    c = luma + (c - luma) * factor;
  }
  return vec4f(c, color.a);
}
`,
};

export const adjustPoint: GpuPoint<typeof adjust.props> = (props) => {
  const look = profileLook(props.profile as Profile, props.profileAmount);
  const sliders = slidersMove(props);
  if (!look && !sliders) return 'same';
  const numbers = adjustNumbers(props);
  const hues = look?.hues ?? [];
  return {
    pass: ADJUST,
    values: {
      profiled: look ? 1 : 0,
      contrastOfLook: look?.contrast ?? 0,
      chromaOfLook: look?.chroma ?? 1,
      muted: look?.muted ?? 0,
      mono: look?.mono ? 1 : 0,
      hues: hues.length,
      sliders: sliders ? 1 : 0,
      gain: numbers.gain,
      lift: numbers.lift / 255,
      contrast: numbers.contrast,
      shift0: numbers.shift[0] / 255,
      shift1: numbers.shift[1] / 255,
      shift2: numbers.shift[2] / 255,
      saturation: numbers.saturation,
      vibrance: numbers.vibrance,
    },
    table: Float32Array.from(
      hues.flatMap((hue) => [
        hue.at,
        hue.width,
        hue.chroma,
        hue.light,
        hue.turn,
      ]),
    ),
  };
};

export const gpuAdjust = pointRenderer(adjustPoint);
