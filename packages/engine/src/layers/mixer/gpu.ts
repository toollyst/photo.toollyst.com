import { WGSL_HSL } from '../../render/gpu/color';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { CURVE_SAMPLES, joinCurves } from '../../render/gpu/tables';
import { bandsAt, isNeutralMixer } from './bands';
import type { mixer } from './spec';

/*
 * Worker only. The Color Mixer on the GPU (`render.ts`): the bands'
 * settings sampled finely round the color wheel as floats and read
 * between samples, then each pixel's hue turned, its color scaled from
 * gray and its brightness scaled, as much as it has a clear color.
 */

const N = CURVE_SAMPLES;

/** Table: hue turn (share of the wheel), saturation and luminance change, round the wheel. */
const MIXER: PixelPass = {
  name: 'color mixer',
  values: [],
  table: true,
  code: /* wgsl */ `
${WGSL_HSL}
fn pixel(color: vec4f) -> vec4f {
  let c = color.rgb;
  let d = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  if (d < 1.0 / 255.0) { return color; }
  // Near-gray pixels have no clear color, so they move little.
  let t = saturate((d - 0.02) / 0.2);
  let colorful = t * t * (3.0 - 2.0 * t);
  if (colorful == 0.0) { return color; }
  let hsl = hsl_of(c);
  let turned = curve_at(hsl.x, 0u, ${N}u) * colorful;
  var n = c;
  if (turned != 0.0) { n = rgb_of_hsl(vec3f(hsl.x + turned, hsl.y, hsl.z)); }
  // Saturation scales the distance from gray, so faint tints stay faint.
  let y = luma_of(n);
  let chroma = max(0.0, 1.0 + curve_at(hsl.x, ${N}u, ${N}u) * colorful);
  // Brightness changes by scaling, so the new color keeps its hue.
  let gain = 1.0 + curve_at(hsl.x, ${2 * N}u, ${N}u) * colorful;
  return vec4f((y + (n - y) * chroma) * gain, color.a);
}
`,
};

export const gpuMixer: GpuRenderer<typeof mixer.props> = (
  input,
  props,
  { device },
) => {
  if (isNeutralMixer(props)) return input;
  const curves = [0, 1, 2].map(() => new Float32Array(N));
  for (let i = 0; i < N; i++) {
    const band = bandsAt(props, (i / (N - 1)) * 360);
    curves[0][i] = band.turn;
    curves[1][i] = band.saturate;
    curves[2][i] = band.light;
  }
  return runPixelPass(device, MIXER, input, {}, joinCurves(curves).table);
};
