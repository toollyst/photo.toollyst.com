import { WGSL_HSL } from '../../render/gpu/color';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { hueSaturationOf, isNeutralHueSaturation } from './color';
import type { hueSaturation } from './spec';

/*
 * Worker only. Hue/Saturation on the GPU, as `color.ts`'s
 * `hueSaturationColor` works it out. The ranges that change something are
 * in the table, seven numbers each, in the order of `Range`.
 */

const HUE_SATURATION: PixelPass = {
  name: 'hue and saturation by range',
  values: ['hue', 'saturation', 'lightness', 'ranges'],
  table: true,
  code: /* wgsl */ `
${WGSL_HSL}
fn moved(v: vec3f, by: f32) -> vec3f {
  let room = select(max(v, vec3f(0.0)), max(1.0 - v, vec3f(0.0)), by > 0.0);
  return v + room * by;
}
fn in_range(hue: f32, r: u32) -> f32 {
  let at = fract(hue - table[r]);
  let full = table[r + 1u];
  let fades = table[r + 2u];
  let to = table[r + 3u];
  if (at < full) { return at / full; }
  if (at <= fades) { return 1.0; }
  if (at < to) { return (to - at) / (to - fades); }
  return 0.0;
}
fn pixel(color: vec4f) -> vec4f {
  let hcl = hcl_of(moved(color.rgb, values.lightness));
  var by = values.hue;
  var keeps = 1.0;
  var toward = 0.0;
  for (var n = 0u; n < u32(values.ranges); n++) {
    let r = n * 7u;
    let share = in_range(hcl.x, r);
    by += table[r + 4u] * share;
    keeps += table[r + 5u] * share;
    toward += table[r + 6u] * share;
  }
  toward = clamp(toward, -1.0, 1.0);
  let left = hcl.y * (1.0 - abs(toward));
  let at = hcl.z + toward * hcl.y / 2.0;
  let scaled = left * max(0.0, keeps) * values.saturation;
  let d = min(scaled, max(left, room_at(at)));
  return vec4f(rgb_of_hcl(vec3f(fract(hcl.x + by), d, at)), color.a);
}
`,
};

export const gpuHueSaturation: GpuRenderer<typeof hueSaturation.props> = (
  input,
  props,
  { device },
) => {
  const settings = hueSaturationOf(props);
  if (isNeutralHueSaturation(settings)) return input;
  const { ranges } = settings;
  const table = Float32Array.from(
    ranges.flatMap((r) => [
      r.from,
      r.full,
      r.fades,
      r.to,
      r.hue,
      r.saturation,
      r.lightness,
    ]),
  );
  return runPixelPass(
    device,
    HUE_SATURATION,
    input,
    {
      hue: settings.hue,
      saturation: settings.saturation,
      lightness: settings.lightness,
      ranges: ranges.length,
    },
    // A buffer holds something even with no range in it.
    table.length ? table : new Float32Array(1),
  );
};
