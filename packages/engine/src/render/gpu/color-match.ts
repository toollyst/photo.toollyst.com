import { type ColorStats, stretchOf } from '../../core/color/color-match';
import type { Rect } from '../../core/types';
import { WGSL_OKLAB } from './color';
import { closePicture, floatsOf, type Picture } from './picture';
import { shrinkPicture } from './resample';

/*
 * Worker only. Match Color's transfer on the GPU (`core/color/color-match.ts`),
 * for the layers that move a picture's colors to another's numbers
 * (Match Color, Harmonize): the numbers counted on the CPU from a small
 * copy's unrounded floats, each pixel moved in Oklab in a pass, unclipped.
 */

/** Longer side of the copy a photo's colors are counted on, as the 8-bit layers'. */
const COUNTED = 256;

/**
 * The `area` (0–1) of a picture made small, each pixel the mean of what
 * it covers (the 8-bit layers let the canvas's smoothing sample it), as
 * levels (0–255, unrounded) to count (`colorStats`). At `size` when given
 * (a picture counted beside another, at the other's size).
 */
export async function countedLevels(
  device: GPUDevice,
  picture: Picture,
  area: Rect = { x: 0, y: 0, width: 1, height: 1 },
  size?: { width: number; height: number },
): Promise<{ width: number; height: number; data: Float32Array }> {
  const x = Math.max(0, area.x) * picture.width;
  const y = Math.max(0, area.y) * picture.height;
  const across = Math.max(
    1,
    Math.min(1, area.x + area.width) * picture.width - x,
  );
  const down = Math.max(
    1,
    Math.min(1, area.y + area.height) * picture.height - y,
  );
  const scale = Math.min(1, COUNTED / Math.max(across, down));
  const width = size?.width ?? Math.max(1, Math.round(across * scale));
  const height = size?.height ?? Math.max(1, Math.round(down * scale));
  const small = shrinkPicture(device, picture, width, height, {
    x,
    y,
    width: across,
    height: down,
  });
  const data = await floatsOf(device, small);
  closePicture(device, small);
  for (let i = 0; i < data.length; i++) data[i] *= 255;
  return { width, height, data };
}

/** `lit` (`core/color/color-match.ts`): light `gain` times as strong. */
export const WGSL_LIT = /* wgsl */ `
fn lit(light: f32, gain: f32) -> f32 {
  if (gain > 1.0 && light > 0.0) {
    return gain * light / (1.0 + (gain - 1.0) * light);
  }
  return gain * light;
}
`;

/**
 * `fn matched(color: vec4f) -> vec4f`: `matchColors` on one pixel, in
 * floats, whites and blacks kept as `values.extremes` says; and
 * `fn matched_lab(lab, keep)`, the same on an Oklab color, for a pass
 * that goes on in Oklab. A pass that uses them declares `MATCH_VALUES`.
 */
export const WGSL_MATCH = /* wgsl */ `
${WGSL_OKLAB}
fn smooth_step(low: f32, high: f32, v: f32) -> f32 {
  let t = clamp((v - low) / (high - low), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
// How much a color counts as white or black (\`extremeness\`).
fn extreme(lab: vec3f) -> f32 {
  let chroma = length(lab.yz);
  let white = smooth_step(0.9, 0.97, lab.x) * (1.0 - smooth_step(0.025, 0.07, chroma));
  let black = 1.0 - smooth_step(0.16, 0.26, lab.x);
  return max(white, black);
}
// \`lab\` moved toward the reference's numbers as far as \`keep\` (0–1) lets it.
fn matched_lab(lab: vec3f, keep: f32) -> vec3f {
  let own = vec3f(values.own0, values.own1, values.own2);
  let reference = vec3f(values.ref0, values.ref1, values.ref2);
  let stretch = vec3f(values.stretch0, values.stretch1, values.stretch2);
  let amount = vec3f(values.light, values.color, values.color);
  let moved = (lab - own) * stretch + reference;
  return lab + (moved - lab) * amount * keep;
}
fn matched(color: vec4f) -> vec4f {
  let light = vec3f(linear_of(color.r), linear_of(color.g), linear_of(color.b));
  let lab = oklab_of(light);
  let keep = select(1.0, 1.0 - extreme(lab), values.extremes == 1.0);
  if (keep <= 0.0) { return color; }
  let rgb = linear_of_oklab(matched_lab(lab, keep));
  return vec4f(encoded_of(rgb.r), encoded_of(rgb.g), encoded_of(rgb.b), color.a);
}
`;

/** The values `WGSL_MATCH` reads. */
export const MATCH_VALUES = [
  'own0',
  'own1',
  'own2',
  'ref0',
  'ref1',
  'ref2',
  'stretch0',
  'stretch1',
  'stretch2',
  'light',
  'color',
  'extremes',
] as const;

/** `WGSL_MATCH`'s values for a transfer from `own` to `reference` (`MatchOptions`). */
export function matchValues(
  own: ColorStats,
  reference: ColorStats,
  light: number,
  color: number,
  ignoreExtremes: boolean,
): Record<(typeof MATCH_VALUES)[number], number> {
  return {
    own0: own.mean[0],
    own1: own.mean[1],
    own2: own.mean[2],
    ref0: reference.mean[0],
    ref1: reference.mean[1],
    ref2: reference.mean[2],
    stretch0: stretchOf(own.deviation[0], reference.deviation[0]),
    stretch1: stretchOf(own.deviation[1], reference.deviation[1]),
    stretch2: stretchOf(own.deviation[2], reference.deviation[2]),
    light,
    color,
    extremes: ignoreExtremes ? 1 : 0,
  };
}
