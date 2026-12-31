import {
  type InkShift,
  isNeutralSelective,
  SELECTIVE_COLORS,
} from '../../adjust/selective-color';
import { type GpuPoint, pointRenderer } from '../../render/gpu/math/fused';
import type { PixelPass } from '../../render/gpu/pass';
import { SELECTIVE_INKS, type selectiveColor } from './spec';

/*
 * Worker only. Selective Color on the GPU (`adjust/selective-color.ts`'s
 * `selectiveColorOf`). An ink change never takes a channel past black or
 * white, as Photoshop's stops it there; light already past them stays.
 * Past 0–1 the colors' weights are shared out to add up to 1, relative
 * ink is none past white, and absolute ink takes the same share of light
 * past white as of white (RT-132).
 */

/** Table: per color (`SELECTIVE_COLORS`) cyan, magenta, yellow and black, −1–1. */
const SELECTIVE: PixelPass = {
  name: 'selective color',
  values: ['relative'],
  table: true,
  code: /* wgsl */ `
// selectiveWeights, in SELECTIVE_COLORS' order.
fn weight_of(color: u32, c: vec3f) -> f32 {
  let most = max(c.r, max(c.g, c.b));
  let least = min(c.r, min(c.g, c.b));
  let middle = c.r + c.g + c.b - most - least;
  switch color {
    case 0u: { return select(0.0, most - middle, most == c.r && c.r > c.g && c.r > c.b); }
    case 1u: { return select(0.0, middle - least, least == c.b && c.b < c.r && c.b < c.g); }
    case 2u: { return select(0.0, most - middle, most == c.g && c.g > c.r && c.g > c.b); }
    case 3u: { return select(0.0, middle - least, least == c.r && c.r < c.g && c.r < c.b); }
    case 4u: { return select(0.0, most - middle, most == c.b && c.b > c.r && c.b > c.g); }
    case 5u: { return select(0.0, middle - least, least == c.g && c.g < c.r && c.g < c.b); }
    case 6u: { return select(0.0, (least - 0.5) * 2.0, least > 0.5); }
    case 7u: { return max(0.0, 1.0 - (abs(most - 0.5) + abs(least - 0.5))); }
    default: { return select(0.0, (0.5 - most) * 2.0, most < 0.5); }
  }
}
fn pixel(color: vec4f) -> vec4f {
  let c = color.rgb;
  var total = 0.0;
  for (var k = 0u; k < 9u; k++) { total += weight_of(k, c); }
  // The weights add up to 1 within 0–1; past it, shared out so they still do.
  let whole = max(1.0, total);
  var out = c;
  // Ink is 1 − value: more cyan takes red away. Relative: none past white.
  // Absolute: its share of light past white as of white.
  let scale = select(max(vec3f(1.0), c), max(vec3f(0.0), 1.0 - c), values.relative > 0.5);
  for (var k = 0u; k < 9u; k++) {
    let amount = weight_of(k, c) / whole;
    if (amount == 0.0) { continue; }
    let ink = vec3f(table[k * 4u], table[k * 4u + 1u], table[k * 4u + 2u]);
    let black = table[k * 4u + 3u];
    let change = clamp(
      ((-1.0 - ink) * black - ink) * scale,
      min(-c, vec3f(0.0)),
      max(1.0 - c, vec3f(0.0)),
    );
    out += change * amount;
  }
  return vec4f(out, color.a);
}
`,
};

export const selectiveColorPoint: GpuPoint<typeof selectiveColor.props> = (
  props,
) => {
  const colors = Object.fromEntries(
    SELECTIVE_COLORS.map((color) => [
      color,
      Object.fromEntries(
        SELECTIVE_INKS.map((ink) => [ink.key, props[`${color}${ink.id}`]]),
      ) as InkShift,
    ]),
  );
  const relative = props.method !== 'absolute';
  if (isNeutralSelective({ colors, relative })) return 'same';
  const table = Float32Array.from(
    SELECTIVE_COLORS.flatMap((color) =>
      SELECTIVE_INKS.map((ink) => colors[color][ink.key] / 100),
    ),
  );
  return { pass: SELECTIVE, values: { relative: relative ? 1 : 0 }, table };
};

export const gpuSelectiveColor = pointRenderer(selectiveColorPoint);
