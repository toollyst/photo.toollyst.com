import {
  type ColorGrading,
  gradeRanges,
  gradeShape,
  isNeutralGrading,
} from '../../adjust/color-grading';
import { type GpuPoint, pointRenderer } from '../../render/gpu/math/fused';
import type { PixelPass } from '../../render/gpu/pass';
import type { colorGrading, GRADE_RANGES } from './spec';

/*
 * Worker only. Color Grading on the GPU (`adjust/color-grading.ts`'s
 * `colorGrading`): each range's tint and brightness, by how much of the
 * range the pixel's luma is in. The ranges are laid over black to white,
 * so a pixel past them counts as black or white.
 */

/** Table: per range (shadows, midtones, highlights, global) tint r, g, b and light. */
const GRADING: PixelPass = {
  name: 'color grading',
  values: ['middle', 'e'],
  table: true,
  code: /* wgsl */ `
// pow(0, e) is undefined in WGSL; here it is 0 (e is 1 or more).
fn weight_pow(x: f32, e: f32) -> f32 {
  return select(pow(x, e), 0.0, x <= 0.0);
}
fn pixel(color: vec4f) -> vec4f {
  let l = clamp(luma_of(color.rgb), 0.0, 1.0);
  // gradeWeights
  let middle = values.middle;
  let t = select(0.5 + 0.5 * (l - middle) / (1.0 - middle), 0.5 * l / middle, l < middle);
  let weights = vec4f(
    weight_pow(1.0 - t, values.e),
    weight_pow(4.0 * t * (1.0 - t), values.e / 2.0),
    weight_pow(t, values.e),
    1.0,
  );
  // Tints fade out at black and white, as they do in Lightroom.
  let room = min(1.0, 4.0 * l * (1.0 - l) + 0.2);
  var out = color.rgb;
  for (var r = 0u; r < 4u; r++) {
    if (weights[r] == 0.0) { continue; }
    let tint = vec3f(table[r * 4u], table[r * 4u + 1u], table[r * 4u + 2u]);
    out += (tint * room + table[r * 4u + 3u]) * weights[r];
  }
  return vec4f(out, color.a);
}
`,
};

type Props = Parameters<GpuPoint<typeof colorGrading.props>>[0];

const gradeOf = (props: Props, range: (typeof GRADE_RANGES)[number]['id']) => ({
  hue: props[`${range}Hue`],
  saturation: props[`${range}Saturation`],
  luminance: props[`${range}Luminance`],
});

export const colorGradingPoint: GpuPoint<typeof colorGrading.props> = (
  props,
) => {
  const grading: ColorGrading = {
    shadows: gradeOf(props, 'shadows'),
    midtones: gradeOf(props, 'midtones'),
    highlights: gradeOf(props, 'highlights'),
    global: gradeOf(props, 'global'),
    blending: props.blending,
    balance: props.balance,
  };
  if (isNeutralGrading(grading)) return 'same';
  return {
    pass: GRADING,
    values: gradeShape(grading.blending, grading.balance),
    table: Float32Array.from(
      gradeRanges(grading).flatMap(({ tint, light }) => [...tint, light]),
    ),
  };
};

export const gpuColorGrading = pointRenderer(colorGradingPoint);
