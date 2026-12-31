import {
  curveFunction,
  isFlatParametric,
  isLinearCurve,
  parametricSamples,
} from '../../core/color/curve';
import { type GpuPoint, pointRenderer } from '../../render/gpu/math/fused';
import type { PixelPass } from '../../render/gpu/pass';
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

export const curvePoint: GpuPoint<typeof curve.props> = (props) => {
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
    return 'same';
  }
  const { table } = joinCurves([
    Float32Array.from(parametricSamples(parametric, N)),
    ...points.map((channel) => sampleCurve(curveFunction(channel))),
  ]);
  return { pass: CURVES, values: {}, table };
};

export const gpuCurve = pointRenderer(curvePoint);
