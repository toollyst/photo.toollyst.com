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

/** `s` (the source) blended onto `b` (the base), both 0–1. */
function blended(blend: CalcBlend, s: number, b: number): number {
  switch (blend) {
    case 'normal':
      return s;
    case 'multiply':
      return s * b;
    case 'screen':
      return 1 - (1 - s) * (1 - b);
    case 'overlay':
      return b < 0.5 ? 2 * s * b : 1 - 2 * (1 - s) * (1 - b);
    case 'hard-light':
      return s < 0.5 ? 2 * s * b : 1 - 2 * (1 - s) * (1 - b);
    case 'soft-light': {
      // As the W3C compositing spec has it.
      if (s <= 0.5) return b - (1 - 2 * s) * b * (1 - b);
      const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
      return b + (2 * s - 1) * (d - b);
    }
    case 'darken':
      return Math.min(s, b);
    case 'lighten':
      return Math.max(s, b);
    case 'difference':
      return Math.abs(s - b);
    case 'exclusion':
      return s + b - 2 * s * b;
    case 'add':
      return Math.min(1, s + b);
    case 'subtract':
      return Math.max(0, b - s);
  }
}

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
