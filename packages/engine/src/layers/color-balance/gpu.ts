import { isNeutralBalance } from '../../adjust/color-balance';
import { WGSL_HSL } from '../../render/gpu/color';
import { type GpuPoint, pointRenderer } from '../../render/gpu/math/fused';
import type { PixelPass } from '../../render/gpu/pass';
import { BALANCE_AXES, BALANCE_RANGES, type colorBalance } from './spec';

/*
 * Worker only. Color Balance on the GPU (`adjust/color-balance.ts`'s
 * `colorBalance`). A shift never pushes a channel past black or white, as
 * Photoshop's clips it there; light already past them stays.
 */

const RANGES = BALANCE_RANGES.map((range) => range.id);

const BALANCE: PixelPass = {
  name: 'color balance',
  values: [
    ...RANGES.flatMap((range) =>
      BALANCE_AXES.map((axis) => `${range}${axis.id}`),
    ),
    'preserve',
  ],
  code: /* wgsl */ `
${WGSL_HSL}
// balanceWeights: shadows, midtones, highlights.
fn weights_of(l: f32) -> vec3f {
  let a = 0.25;
  let b = 0.333;
  return vec3f(
    saturate((l - b) / -a + 0.5),
    saturate((l - b) / a + 0.5) * saturate((l + b - 1.0) / -a + 0.5),
    saturate((l + b - 1.0) / a + 0.5),
  ) * 0.7;
}
fn pixel(color: vec4f) -> vec4f {
  let c = color.rgb;
  let l = (max(c.r, max(c.g, c.b)) + min(c.r, min(c.g, c.b))) / 2.0;
  let w = weights_of(l);
  let shift =
    vec3f(values.shadowsRed, values.shadowsGreen, values.shadowsBlue) * w.x +
    vec3f(values.midtonesRed, values.midtonesGreen, values.midtonesBlue) * w.y +
    vec3f(values.highlightsRed, values.highlightsGreen, values.highlightsBlue) * w.z;
  var out = clamp(c + shift, min(c, vec3f(0.0)), max(c, vec3f(1.0)));
  // withLightness: its hue and saturation, the pixel's lightness; chroma
  // past HSL's room kept as it is.
  if (values.preserve > 0.5) {
    let hcl = hcl_of(out);
    out = rgb_of_hcl(vec3f(hcl.x, chroma_at(hcl.y, hcl.z, l, 1.0), l));
  }
  return vec4f(out, color.a);
}
`,
};

export const colorBalancePoint: GpuPoint<typeof colorBalance.props> = (
  props,
) => {
  const shiftOf = (range: (typeof RANGES)[number]) =>
    Object.fromEntries(
      BALANCE_AXES.map((axis) => [axis.key, props[`${range}${axis.id}`]]),
    ) as { red: number; green: number; blue: number };
  const neutral = isNeutralBalance({
    shadows: shiftOf('shadows'),
    midtones: shiftOf('midtones'),
    highlights: shiftOf('highlights'),
    preserveLuminosity: props.preserveLuminosity,
  });
  if (neutral) return 'same';
  const values: Record<string, number> = {
    preserve: props.preserveLuminosity ? 1 : 0,
  };
  for (const range of RANGES) {
    for (const axis of BALANCE_AXES) {
      values[`${range}${axis.id}`] = props[`${range}${axis.id}`] / 100;
    }
  }
  return { pass: BALANCE, values };
};

export const gpuColorBalance = pointRenderer(colorBalancePoint);
