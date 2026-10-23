import { tintColor } from '../../adjust/channels';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { blackWhite } from './spec';

/*
 * Worker only. Black & White on the GPU (`adjust/channels.ts`'s
 * `blackWhite`): each pixel's gray from how much of each of six colors it
 * holds, and the tint over it.
 */

const BLACK_WHITE: PixelPass = {
  name: 'black and white',
  values: [
    'reds',
    'yellows',
    'greens',
    'cyans',
    'blues',
    'magentas',
    'tint0',
    'tint1',
    'tint2',
  ],
  code: /* wgsl */ `
// grayOf: the smallest channel, plus the part it shares with its second at
// the secondary color's weight (the two largest), plus the rest of its
// largest at the primary's. Where two channels tie, the weight they would
// choose between multiplies nothing.
fn gray_of(c: vec3f) -> f32 {
  let most = max(c.r, max(c.g, c.b));
  let least = min(c.r, min(c.g, c.b));
  let middle = c.r + c.g + c.b - most - least;
  var primary = values.blues;
  if (c.r >= c.g && c.r >= c.b) { primary = values.reds; }
  else if (c.g >= c.b) { primary = values.greens; }
  var secondary = values.yellows;
  if (c.r <= c.g && c.r <= c.b) { secondary = values.cyans; }
  else if (c.g <= c.b) { secondary = values.magentas; }
  return least + (middle - least) * secondary + (most - middle) * primary;
}
fn pixel(color: vec4f) -> vec4f {
  let v = gray_of(color.rgb);
  // The tint most in the midtones, none at black or white (or past them).
  let w = max(0.0, min(v, 1.0 - v)) / 0.5;
  let tint = vec3f(values.tint0, values.tint1, values.tint2);
  return vec4f(vec3f(v) + tint * w, color.a);
}
`,
};

export const gpuBlackWhite: GpuRenderer<typeof blackWhite.props> = (
  input,
  props,
  { device },
) => {
  const tint = props.tint
    ? tintColor(props.tintHue, props.tintSaturation)
    : [0, 0, 0];
  return runPixelPass(device, BLACK_WHITE, input, {
    reds: props.reds / 100,
    yellows: props.yellows / 100,
    greens: props.greens / 100,
    cyans: props.cyans / 100,
    blues: props.blues / 100,
    magentas: props.magentas / 100,
    tint0: tint[0] / 255,
    tint1: tint[1] / 255,
    tint2: tint[2] / 255,
  });
};
