import {
  harmonyGains,
  harmonySliders,
  harmonyStats,
} from '../../filters/composite';
import {
  countedLevels,
  MATCH_VALUES,
  matchValues,
  WGSL_LIT,
  WGSL_MATCH,
} from '../../render/gpu/color-match';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { harmonize } from './spec';

/*
 * Worker only. Harmonize on the GPU (`render.ts`, `filters/composite.ts`):
 * the numbers of what the layer holds and of the background where it
 * doesn't cover it, counted on small copies from unrounded floats; then
 * each pixel moved toward the background's by Match Color's transfer and
 * by the sliders in Oklab, in floats, nothing rounded or clipped between.
 */

const HARMONIZE: PixelPass = {
  name: 'harmonize',
  values: [
    ...MATCH_VALUES,
    'matching',
    'sliding',
    'moveL',
    'scale',
    'moveA',
    'moveB',
    'lighting',
    'red',
    'green',
    'blue',
  ],
  code: /* wgsl */ `
${WGSL_MATCH}
${WGSL_LIT}
fn pixel(color: vec4f) -> vec4f {
  let slid = values.sliding == 1.0 && color.a != 0.0;
  if (values.matching == 0.0 && values.lighting == 0.0 && !slid) { return color; }
  var light = vec3f(linear_of(color.r), linear_of(color.g), linear_of(color.b));
  if (values.lighting == 1.0) {
    light = vec3f(
      lit(light.r, values.red),
      lit(light.g, values.green),
      lit(light.b, values.blue),
    );
  }
  var lab = oklab_of(light);
  // Matched and slid in Oklab, not back through RGB between them.
  if (values.matching == 1.0) { lab = matched_lab(lab, 1.0); }
  if (slid) {
    lab = vec3f(
      max(0.0, lab.x + values.moveL),
      lab.y * values.scale + values.moveA,
      lab.z * values.scale + values.moveB,
    );
  }
  let rgb = linear_of_oklab(lab);
  return vec4f(encoded_of(rgb.r), encoded_of(rgb.g), encoded_of(rgb.b), color.a);
}
`,
};

/** Off a layer there is no background to match: the input as it is. */
export const gpuHarmonize: GpuRenderer<typeof harmonize.props> = async (
  input,
  props,
  { device, under },
) => {
  if (!under) return input;
  const strength = props.strength / 100;
  const sliders = harmonySliders(props);
  const subject = await countedLevels(device, input);
  const background = await countedLevels(device, under, undefined, subject);
  const isLight = props.how === 'light';
  const gains =
    isLight && strength > 0
      ? harmonyGains(
          subject.data,
          background.data,
          subject.width,
          subject.height,
          strength,
        )
      : null;
  const stats =
    !isLight && strength > 0
      ? harmonyStats(
          subject.data,
          background.data,
          subject.width,
          subject.height,
        )
      : null;
  if (!stats && !gains && !sliders) return input;
  const match = stats
    ? matchValues(stats.own, stats.reference, strength, strength, false)
    : matchValues(NO_STATS, NO_STATS, 0, 0, false);
  return runPixelPass(device, HARMONIZE, input, {
    ...match,
    matching: stats ? 1 : 0,
    sliding: sliders ? 1 : 0,
    moveL: sliders?.moveL ?? 0,
    scale: sliders?.scale ?? 1,
    moveA: sliders?.moveA ?? 0,
    moveB: sliders?.moveB ?? 0,
    lighting: gains ? 1 : 0,
    red: gains?.[0] ?? 1,
    green: gains?.[1] ?? 1,
    blue: gains?.[2] ?? 1,
  });
};

/** Numbers for a pass that matches nothing. */
const NO_STATS = {
  mean: [0, 0, 0] as [number, number, number],
  deviation: [0, 0, 0] as [number, number, number],
};
