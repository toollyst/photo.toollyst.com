import { channelBlend } from '../core/color/blend-modes';

/*
 * Photoshop's Calculations: one gray mask (a source) blended onto another
 * (the base) by a blending mode at an opacity, as the two channels become
 * a new one. One byte a pixel in, one out. Pure: no canvas.
 */

export const CALC_BLENDS = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'soft-light',
  'hard-light',
  'darken',
  'lighten',
  'difference',
  'exclusion',
  'add',
  'subtract',
] as const;
export type CalcBlend = (typeof CALC_BLENDS)[number];

/** The layers' formula for each (`core/color/blend-modes.ts`): Add is Linear Dodge. */
const FORMULA = {
  normal: channelBlend('source-over'),
  multiply: channelBlend('multiply'),
  screen: channelBlend('screen'),
  overlay: channelBlend('overlay'),
  'soft-light': channelBlend('soft-light'),
  'hard-light': channelBlend('hard-light'),
  darken: channelBlend('darken'),
  lighten: channelBlend('lighten'),
  difference: channelBlend('difference'),
  exclusion: channelBlend('exclusion'),
  add: channelBlend('linear-dodge'),
  subtract: channelBlend('subtract'),
} satisfies Record<CalcBlend, (b: number, s: number) => number>;

/** `s` (the source) blended onto `b` (the base), both 0–1; 0–1 out. */
const blended = (blend: CalcBlend, s: number, b: number) =>
  Math.min(1, Math.max(0, FORMULA[blend](b, s)));

/**
 * `source` blended onto `base` by `blend` at `opacity` (0–100), as a new
 * mask the same size.
 */
export function calculate(
  source: Uint8ClampedArray,
  base: Uint8ClampedArray,
  blend: CalcBlend,
  opacity = 100,
): Uint8ClampedArray {
  const share = Math.min(100, Math.max(0, opacity)) / 100;
  const out = new Uint8ClampedArray(base.length);
  // Every pair of bytes gives one answer: a table, not a sum a pixel.
  const table = new Uint8ClampedArray(256 * 256);
  for (let s = 0; s < 256; s++) {
    for (let b = 0; b < 256; b++) {
      const mixed = blended(blend, s / 255, b / 255);
      table[s * 256 + b] = Math.round(
        (b / 255 + (mixed - b / 255) * share) * 255,
      );
    }
  }
  for (let p = 0; p < out.length; p++)
    out[p] = table[source[p] * 256 + base[p]];
  return out;
}
