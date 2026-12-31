import {
  BLEND_IF_CHANNELS,
  type BlendIf,
  isFullRange,
} from '../../core/color/blend-if';
import { type PixelPass, runPixelPass } from './pass';
import type { Picture } from './picture';

/*
 * Worker only. Photoshop's Blend If on the GPU (`render/blend.ts`'s
 * `withBlendIf`, `core/color/blend-if.ts`'s `blendIfWeight`): how much a layer
 * shows by its own pixels and the ones under it, worked out at each pixel
 * unrounded and folded into its mask. Ranges are in levels (0–255), as
 * the layer keeps them. Past 0–255 (RT-122): a white end with both
 * points at 255 is open above (a value past white counts as inside it), a
 * black end with both points at 0 open below (a value under 0 counts as
 * inside it); an end with a point moved in keeps its limit, a fade to the
 * far end running on past it, as `core/color/blend-if.ts`'s `rangeWeight` has
 * it.
 */

const VALUES = [
  'channel',
  'self_on',
  'self_black',
  'self_black_split',
  'self_white_split',
  'self_white',
  'under_on',
  'under_black',
  'under_black_split',
  'under_white_split',
  'under_white',
] as const;

const WGSL = /* wgsl */ `
// How much (0–1) a value in levels is let through by a range.
fn range_weight(v: f32, black_end: f32, black_split: f32, white_split: f32, white_end: f32) -> f32 {
  let black = min(black_end, black_split);
  let black_full = max(black_end, black_split);
  let white_full = min(white_end, white_split);
  let white = max(white_end, white_split);
  // An end with both points at the far end is open past it; a split one
  // fades on past it (below).
  if (v > 255.0 && white_full >= 255.0) { return 1.0; }
  if (v < 0.0 && black_full <= 0.0) { return 1.0; }
  var w = 1.0;
  if (v < black) { return 0.0; }
  if (v < black_full) { w = (v - black) / (black_full - black); }
  if (v > white) { return 0.0; }
  if (v > white_full) { w = min(w, (white - v) / (white - white_full)); }
  return w;
}
fn channel_of(c: vec4f) -> f32 {
  let levels = c.rgb * 255.0;
  switch u32(values.channel) {
    case 1u: { return levels.r; }
    case 2u: { return levels.g; }
    case 3u: { return levels.b; }
    default: { return 0.299 * levels.r + 0.587 * levels.g + 0.114 * levels.b; }
  }
}
fn shows(color: vec4f) -> f32 {
  var w = 1.0;
  if (values.self_on > 0.5) {
    w *= range_weight(channel_of(color), values.self_black, values.self_black_split, values.self_white_split, values.self_white);
  }
  if (values.under_on > 0.5) {
    w *= range_weight(channel_of(textureLoad(under, here, 0)), values.under_black, values.under_black_split, values.under_white_split, values.under_white);
  }
  return w;
}
`;

const ALONE: PixelPass = {
  name: 'blend if',
  values: VALUES,
  pictures: ['under'],
  code: `${WGSL}
fn pixel(color: vec4f) -> vec4f { return vec4f(0.0, 0.0, 0.0, shows(color)); }
`,
};

const MASKED: PixelPass = {
  name: 'blend if, masked',
  values: VALUES,
  pictures: ['under', 'mask'],
  code: `${WGSL}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(0.0, 0.0, 0.0, shows(color) * textureLoad(mask, here, 0).a);
}
`,
};

/**
 * The mask a layer blends through (its alpha; the whole layer when null)
 * with its Blend If folded in: where the layer's own pixels (`layer`) or
 * those under it (`under`) are out of range, nothing shows. A new picture
 * the size of `under`; the others are left to the caller. The pictures
 * are all one size.
 */
export function blendIfPicture(
  device: GPUDevice,
  mask: Picture | null,
  layer: Picture,
  under: Picture,
  settings: BlendIf,
): Picture {
  const values: Record<string, number> = {
    channel: BLEND_IF_CHANNELS.indexOf(settings.channel),
    self_on: isFullRange(settings.self) ? 0 : 1,
    under_on: isFullRange(settings.under) ? 0 : 1,
  };
  for (const side of ['self', 'under'] as const) {
    const range = settings[side];
    values[`${side}_black`] = range.black;
    values[`${side}_black_split`] = range.blackSplit;
    values[`${side}_white_split`] = range.whiteSplit;
    values[`${side}_white`] = range.white;
  }
  return mask
    ? runPixelPass(device, MASKED, layer, values, {
        pictures: { under, mask },
      })
    : runPixelPass(device, ALONE, layer, values, { pictures: { under } });
}
