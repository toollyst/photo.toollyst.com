import { hashBits } from '../../filters/hash';
import { hashString } from '../hash';

/*
 * How a layer (or a part of one) mixes with what is under it: Photoshop's
 * 27 blend modes (RT-135), in its menu's order. The canvas's composite
 * operations keep their names; the others are named the same way.
 */

export const BLEND_MODES = [
  { value: 'source-over', label: 'Normal' },
  { value: 'dissolve', label: 'Dissolve' },
  { value: 'darken', label: 'Darken' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'color-burn', label: 'Color burn' },
  { value: 'linear-burn', label: 'Linear burn' },
  { value: 'darker-color', label: 'Darker color' },
  { value: 'lighten', label: 'Lighten' },
  { value: 'screen', label: 'Screen' },
  { value: 'color-dodge', label: 'Color dodge' },
  { value: 'linear-dodge', label: 'Linear dodge (add)' },
  { value: 'lighter-color', label: 'Lighter color' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'soft-light', label: 'Soft light' },
  { value: 'hard-light', label: 'Hard light' },
  { value: 'vivid-light', label: 'Vivid light' },
  { value: 'linear-light', label: 'Linear light' },
  { value: 'pin-light', label: 'Pin light' },
  { value: 'hard-mix', label: 'Hard mix' },
  { value: 'difference', label: 'Difference' },
  { value: 'exclusion', label: 'Exclusion' },
  { value: 'subtract', label: 'Subtract' },
  { value: 'divide', label: 'Divide' },
  { value: 'hue', label: 'Hue' },
  { value: 'saturation', label: 'Saturation' },
  { value: 'color', label: 'Color' },
  { value: 'luminosity', label: 'Luminosity' },
] as const;

export type BlendMode = (typeof BLEND_MODES)[number]['value'];

export const isBlendMode = (value: unknown): value is BlendMode =>
  BLEND_MODES.some((mode) => mode.value === value);

/*
 * The 16 the 8-bit canvas has as composite operations, which SVG's
 * `mix-blend-mode` and PDF's `/BM` name too (`svgBlend`, `pdfBlend`).
 * What the old engine draws with the canvas alone (layer styles, a
 * gradient's mix, a vector's appearance, a selection's fill) offers these.
 * A layer's own blend offers all 27; the old engine refuses the others
 * (`canvasBlend`: the layer shows its error) rather than draw them as
 * Normal. They blend on the GPU engine (docs/high-bit-pipeline.md).
 */
const ON_CANVAS = [
  'source-over',
  'darken',
  'multiply',
  'color-burn',
  'lighten',
  'screen',
  'color-dodge',
  'overlay',
  'soft-light',
  'hard-light',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity',
] as const satisfies readonly BlendMode[];

export type CanvasBlend = (typeof ON_CANVAS)[number];

export const isCanvasBlend = (value: unknown): value is CanvasBlend =>
  ON_CANVAS.includes(value as CanvasBlend);

/** The modes the canvas has, in the same order. */
export const CANVAS_BLEND_MODES = BLEND_MODES.filter(
  (
    mode,
  ): mode is Extract<(typeof BLEND_MODES)[number], { value: CanvasBlend }> =>
    isCanvasBlend(mode.value),
);

/** Why the canvas can't blend by `mode`; null when it can. */
export function notOnCanvas(mode: string): string | null {
  if (isCanvasBlend(mode)) return null;
  const label = BLEND_MODES.find((each) => each.value === mode)?.label;
  return label
    ? `${label} blends only in the 32-bit engine, which isn’t on yet.`
    : `“${mode}” is not a blend mode.`;
}

/**
 * A blend as the canvas's composite operation; for a mode only the GPU
 * engine has, an error that says so (`notOnCanvas`).
 */
export function canvasBlend(mode: string): CanvasBlend {
  if (isCanvasBlend(mode)) return mode;
  throw new Error(notOnCanvas(mode) ?? mode);
}

/** A blend mode as SVG's `mix-blend-mode` says it. */
export const svgBlend = (mode: CanvasBlend) =>
  mode === 'source-over' ? 'normal' : mode;

/** A blend mode as PDF's `/BM` names it (`color-dodge` → `ColorDodge`). */
export const pdfBlend = (mode: CanvasBlend) =>
  mode === 'source-over'
    ? 'Normal'
    : mode
        .split('-')
        .map((word) => word[0].toUpperCase() + word.slice(1))
        .join('');

/*
 * The modes' formulas: the mix B(backdrop, source) of two straight colors,
 * as the Compositing and Blending specification has the canvas's (which
 * Photoshop shares) and as Photoshop documents the others. The GPU's blend
 * pass has the same in WGSL (`render/gpu/blend.ts`); these work out exact
 * results on the CPU, and the brush's texture and dual-tip modes and
 * Calculations use them too.
 *
 * Past 0–1 (the user's decision, 2026-10-23, RT-121), as Photoshop splits
 * them: the modes it runs at 32 bits (`FLOAT_BLENDS`) run on the values as
 * they are, nothing clipped; for Hue, Saturation, Color and Luminosity the
 * color clip keeps only its clip toward 0 (which keeps the hue's order),
 * never one above 1, which would turn a bright color round. Every other
 * mode mixes its inputs as they are in 0–1, as Photoshop's 16 bits do;
 * the rest of the stack stays float. `clipped` is the 8-bit and 16-bit
 * rule instead: the spec's color clip both ways (the canvas's).
 */

/** The modes that run on floats as they are, as Photoshop's 32 bits allow them. */
export const FLOAT_BLENDS: ReadonlySet<string> = new Set([
  'source-over',
  'multiply',
  'darken',
  'lighten',
  'difference',
  'linear-dodge',
  'subtract',
  'divide',
  'darker-color',
  'lighter-color',
  'hue',
  'saturation',
  'color',
  'luminosity',
]);

/**
 * Where a mode picks by comparing (Hard Mix's sum to 1, Darker and
 * Lighter Color's totals), values this close count as equal: levels that
 * tie (100 + 155 = 255) come apart by a float's rounding, and an edge must
 * not fall either way by it, nor differently on the GPU.
 */
export const BLEND_TIE = 2 ** -20;

/**
 * Divide's smallest divisor: black (or below) divides as the darkest 8-bit
 * level above it. Photoshop turns any base white over black, black too, a
 * jump from a divisor a hair above black; here the result runs on from
 * there, finite, and a black base stays black.
 */
export const DIVIDE_FLOOR = 1 / 255;

const hardLight = (b: number, s: number) =>
  s <= 0.5 ? b * 2 * s : b + (2 * s - 1) - b * (2 * s - 1);
const dodge = (b: number, s: number) =>
  b === 0 ? 0 : s >= 1 ? 1 : Math.min(1, b / (1 - s));
const burn = (b: number, s: number) =>
  b >= 1 ? 1 : s <= 0 ? 0 : 1 - Math.min(1, (1 - b) / s);

type Channel = (b: number, s: number) => number;

const FORMULAS = {
  'source-over': (_b, s) => s,
  // Normal where it shows; which pixels show is `dissolveShare`'s.
  dissolve: (_b, s) => s,
  darken: (b, s) => Math.min(b, s),
  multiply: (b, s) => b * s,
  'color-burn': burn,
  'linear-burn': (b, s) => Math.max(0, b + s - 1),
  lighten: (b, s) => Math.max(b, s),
  screen: (b, s) => b + s - b * s,
  'color-dodge': dodge,
  'linear-dodge': (b, s) => b + s,
  overlay: (b, s) => hardLight(s, b),
  'soft-light': (b, s) => {
    if (s <= 0.5) return b - (1 - 2 * s) * b * (1 - b);
    const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
    return b + (2 * s - 1) * (d - b);
  },
  'hard-light': hardLight,
  'vivid-light': (b, s) => (s <= 0.5 ? burn(b, 2 * s) : dodge(b, 2 * s - 1)),
  'linear-light': (b, s) => Math.min(1, Math.max(0, b + 2 * s - 1)),
  'pin-light': (b, s) =>
    s <= 0.5 ? Math.min(b, 2 * s) : Math.max(b, 2 * s - 1),
  'hard-mix': (b, s) => (b + s >= 1 - BLEND_TIE ? 1 : 0),
  difference: (b, s) => Math.abs(b - s),
  exclusion: (b, s) => b + s - 2 * b * s,
  subtract: (b, s) => b - s,
  divide: (b, s) => b / Math.max(s, DIVIDE_FLOOR),
} satisfies Partial<Record<BlendMode, Channel>>;

/** The separable modes' formulas for one channel, by mode. */
export const SEPARABLE_BLENDS: Partial<Record<BlendMode, Channel>> = FORMULAS;

/** One separable mode's formula for a channel, 0–1 in (the brush's, Calculations'). */
export const channelBlend = (mode: keyof typeof FORMULAS): Channel =>
  FORMULAS[mode];

export type Rgb = readonly [number, number, number];

const lum = ([r, g, b]: Rgb) => 0.3 * r + 0.59 * g + 0.11 * b;

/** Darker and Lighter Color compare "the total of all channel values" (Adobe). */
const total = ([r, g, b]: Rgb) => r + g + b;

/**
 * The spec's color clip: toward 0 (a luminosity at or below 0 leaves its
 * gray), and when `clipped`, below 1 too (the 8-bit rule); neither ever
 * turns the color's order round.
 */
function clipColor(c: Rgb, clipped: boolean): Rgb {
  const l = lum(c);
  const n = Math.min(...c);
  const x = Math.max(...c);
  let [r, g, b] = c;
  if (n < 0) {
    const k = l > 0 ? l / (l - n) : 0;
    [r, g, b] = [l + (r - l) * k, l + (g - l) * k, l + (b - l) * k];
  }
  if (clipped && x > 1) {
    const k = (1 - l) / (x - l);
    [r, g, b] = [l + (r - l) * k, l + (g - l) * k, l + (b - l) * k];
  }
  return [r, g, b];
}

function setLum(c: Rgb, l: number, clipped: boolean): Rgb {
  const d = l - lum(c);
  return clipColor([c[0] + d, c[1] + d, c[2] + d], clipped);
}

const sat = (c: Rgb) => Math.max(...c) - Math.min(...c);

function setSat(c: Rgb, s: number): Rgb {
  const n = Math.min(...c);
  const x = Math.max(...c);
  if (x <= n) return [0, 0, 0];
  const k = s / (x - n);
  return [(c[0] - n) * k, (c[1] - n) * k, (c[2] - n) * k];
}

const unit = (v: number) => Math.min(1, Math.max(0, v));

/**
 * B(backdrop, source): the mode's mix of two straight colors (Normal for
 * one it doesn't know), past 0–1 by the rule above; `clipped`, the 8-bit
 * rule (the canvas's).
 */
export function blendColors(
  mode: string,
  b: Rgb,
  s: Rgb,
  clipped = false,
): Rgb {
  switch (mode) {
    case 'hue':
      return setLum(setSat(s, sat(b)), lum(b), clipped);
    case 'saturation':
      return setLum(setSat(b, sat(s)), lum(b), clipped);
    case 'color':
      return setLum(s, lum(b), clipped);
    case 'luminosity':
      return setLum(b, lum(s), clipped);
    case 'darker-color':
      return total(s) < total(b) - BLEND_TIE ? s : b;
    case 'lighter-color':
      return total(s) > total(b) + BLEND_TIE ? s : b;
  }
  const f = SEPARABLE_BLENDS[mode as BlendMode];
  if (!f) return s;
  if (!FLOAT_BLENDS.has(mode)) {
    return [
      f(unit(b[0]), unit(s[0])),
      f(unit(b[1]), unit(s[1])),
      f(unit(b[2]), unit(s[2])),
    ];
  }
  return [f(b[0], s[0]), f(b[1], s[1]), f(b[2], s[2])];
}

/*
 * Dissolve: each full-size pixel shows the layer whole, or not at all, as
 * likely as the layer covers it (its alpha × opacity × mask), by a
 * threshold fixed for the pixel and the layer's seed. The pattern is the
 * full-size picture's at every size: a preview's pixel shows the share of
 * the full-size pixels under it that show, so a preview is the full size
 * made smaller. The GPU's blend pass has the same (`render/gpu/blend.ts`).
 */

/** How many full-size pixels a preview pixel reads at most, along each side. */
export const DISSOLVE_SAMPLES = 8;

/** A layer's own Dissolve pattern, from its id: the same at every render. */
export const dissolveSeed = (id: string) => Number.parseInt(hashString(id), 16);

/** The full-size pixels under one picture pixel, along one side: [from, to). */
function under(at: number, perPixel: number): [number, number] {
  const from = Math.ceil(at * perPixel - 0.5);
  const to = Math.ceil((at + 1) * perPixel - 0.5);
  if (to > from) return [from, to];
  // A picture larger than full size: the one its middle is on.
  const middle = Math.floor((at + 0.5) * perPixel);
  return [middle, middle + 1];
}

/**
 * The share (0–1) of picture pixel `x`, `y` that a Dissolve layer covering
 * it by `coverage` (0–1) shows over, `perPixel` full-size pixels to one of
 * the picture's (1 / its scale). At full size, 0 or 1.
 */
export function dissolveShare(
  x: number,
  y: number,
  perPixel: number,
  seed: number,
  coverage: number,
): number {
  const [x0, x1] = under(x, perPixel);
  const [y0, y1] = under(y, perPixel);
  const spanX = x1 - x0;
  const spanY = y1 - y0;
  const mx = Math.min(spanX, DISSOLVE_SAMPLES);
  const my = Math.min(spanY, DISSOLVE_SAMPLES);
  let shown = 0;
  for (let j = 0; j < my; j++) {
    // Evenly across the span, in whole numbers as the GPU counts them.
    const fy = y0 + Math.floor(((2 * j + 1) * spanY) / (2 * my));
    for (let i = 0; i < mx; i++) {
      const fx = x0 + Math.floor(((2 * i + 1) * spanX) / (2 * mx));
      // 24 bits: a float holds them exactly on both engines.
      const threshold = (hashBits(fx, fy, seed) >>> 8) / 16777216;
      if (threshold < coverage) shown++;
    }
  }
  return shown / (mx * my);
}
