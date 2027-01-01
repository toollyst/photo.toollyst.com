import { noiseRamp } from '../../core/paint/noise-gradient';
import { channelsAt, gradientStops } from '../../core/paint/paint-geometry';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { CURVE_SAMPLES, joinCurves } from '../../render/gpu/tables';
import { noiseGradientOf } from '../noise-gradient';
import type { gradientMap } from './spec';

/*
 * Worker only. Gradient Map on the GPU (`adjust/tones.ts`'s `gradientMap`):
 * Photoshop's gray of each pixel looked up in the gradient, its colors
 * sampled finely as floats (a noise gradient's 256) and read between
 * samples. Past black or white the gradient's end color.
 */

/** Table: the gradient's red, green and blue, `count` samples each. */
const GRADIENT_MAP: PixelPass = {
  name: 'gradient map',
  values: ['count'],
  table: true,
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let gray = clamp(gray601_of(color.rgb), 0.0, 1.0);
  let n = u32(values.count);
  return vec4f(curve_at(gray, 0u, n), curve_at(gray, n, n), curve_at(gray, 2u * n, n), color.a);
}
`,
};

export const gpuGradientMap: GpuRenderer<typeof gradientMap.props> = (
  input,
  props,
  { device },
) => {
  const noise = noiseGradientOf(props);
  const ramp = noise ? noiseRamp(noise) : null;
  const stops = gradientStops(props.from, props.stops, props.to, props.between);
  const count = ramp ? 256 : CURVE_SAMPLES;
  const channels = [0, 1, 2].map(() => new Float32Array(count));
  for (let i = 0; i < count; i++) {
    const at = props.reverse ? count - 1 - i : i;
    const color = ramp
      ? ramp.subarray(at * 4, at * 4 + 3)
      : (channelsAt(stops, at / (count - 1)) ?? [0, 0, 0]);
    for (let c = 0; c < 3; c++) channels[c][i] = color[c] / 255;
  }
  return runPixelPass(
    device,
    GRADIENT_MAP,
    input,
    { count },
    joinCurves(channels).table,
  );
};
