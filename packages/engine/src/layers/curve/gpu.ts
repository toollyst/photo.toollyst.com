import {
  curveFunction,
  isFlatParametric,
  isLinearCurve,
  parametricSamples,
} from '../../core/color/curve';
import { WGSL_OKLAB } from '../../render/gpu/color';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import {
  CURVE_SAMPLES,
  joinCurves,
  sampleCurve,
} from '../../render/gpu/tables';
import type { curve } from './spec';

/*
 * Worker only. Curves on the GPU, as `render.ts` chains its tables: the
 * parametric curve, each channel's own curve, then the curve for all of
 * them, each sampled finely as floats (`CURVE_SAMPLES`) and read between
 * samples. Past white a curve carries on along its last stretch.
 */

const N = CURVE_SAMPLES;

/**
 * As `CURVES`, the colors as strong as each channel's own curve alone makes
 * them, or so much of the way to what all of them together do.
 */
const REFINED: PixelPass = {
  name: 'curves, saturation refined',
  values: ['refine'],
  table: true,
  code: /* wgsl */ `
${WGSL_OKLAB}
fn own_of(v: f32, own: u32) -> f32 { return curve_at(v, own * ${N}u, ${N}u); }
fn all_of(v: f32, own: u32) -> f32 {
  return curve_at(own_of(curve_at(v, 0u, ${N}u), own), ${4 * N}u, ${N}u);
}
fn lab_of(c: vec3f) -> vec3f {
  return oklab_of(vec3f(linear_of(c.r), linear_of(c.g), linear_of(c.b)));
}
fn pixel(color: vec4f) -> vec4f {
  let full = lab_of(vec3f(all_of(color.r, 1u), all_of(color.g, 2u), all_of(color.b, 3u)));
  let kept = lab_of(vec3f(own_of(color.r, 1u), own_of(color.g, 2u), own_of(color.b, 3u)));
  let out = linear_of_oklab(vec3f(full.x, mix(kept.yz, full.yz, values.refine)));
  return vec4f(encoded_of(out.r), encoded_of(out.g), encoded_of(out.b), color.a);
}
`,
};

/** Table: parametric, red, green, blue, all (rgb), `N` samples each. */
const CURVES: PixelPass = {
  name: 'curves',
  values: [],
  table: true,
  code: /* wgsl */ `
fn through(v: f32, own: u32) -> f32 {
  let parametric = curve_at(v, 0u, ${N}u);
  return curve_at(curve_at(parametric, own * ${N}u, ${N}u), ${4 * N}u, ${N}u);
}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(through(color.r, 1u), through(color.g, 2u), through(color.b, 3u), color.a);
}
`,
};

export const gpuCurve: GpuRenderer<typeof curve.props> = (
  input,
  props,
  { device },
) => {
  const { rgb, red, green, blue } = props.curve;
  const parametric = {
    shadows: props.shadows,
    darks: props.darks,
    lights: props.lights,
    highlights: props.highlights,
    splits: [
      props.splitShadows,
      props.splitMidtones,
      props.splitHighlights,
    ] as const,
  };
  const points = [red, green, blue, rgb];
  if (isFlatParametric(parametric) && points.every(isLinearCurve)) {
    return input;
  }
  const { table } = joinCurves([
    Float32Array.from(parametricSamples(parametric, N)),
    ...points.map((channel) => sampleCurve(curveFunction(channel, props.free))),
  ]);
  return props.refine < 100
    ? runPixelPass(
        device,
        REFINED,
        input,
        { refine: props.refine / 100 },
        table,
      )
    : runPixelPass(device, CURVES, input, {}, table);
};
