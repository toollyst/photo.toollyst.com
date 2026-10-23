/*
 * How a layer (or a part of one) mixes with what is under it: the canvas's
 * composite operations, as every blend setting keeps them. SVG's
 * `mix-blend-mode` and PDF's `/BM` name the same modes (`svgBlend`,
 * `pdfBlend`).
 */

export const BLEND_MODES = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
  { value: 'color-dodge', label: 'Color dodge' },
  { value: 'color-burn', label: 'Color burn' },
  { value: 'hard-light', label: 'Hard light' },
  { value: 'soft-light', label: 'Soft light' },
  { value: 'difference', label: 'Difference' },
  { value: 'exclusion', label: 'Exclusion' },
  { value: 'hue', label: 'Hue' },
  { value: 'saturation', label: 'Saturation' },
  { value: 'color', label: 'Color' },
  { value: 'luminosity', label: 'Luminosity' },
] as const;

export type BlendMode = (typeof BLEND_MODES)[number]['value'];

export const isBlendMode = (value: unknown): value is BlendMode =>
  BLEND_MODES.some((mode) => mode.value === value);

/** A blend mode as SVG's `mix-blend-mode` says it. */
export const svgBlend = (mode: BlendMode) =>
  mode === 'source-over' ? 'normal' : mode;

/** A blend mode as PDF's `/BM` names it (`color-dodge` → `ColorDodge`). */
export const pdfBlend = (mode: BlendMode) =>
  mode === 'source-over'
    ? 'Normal'
    : mode
        .split('-')
        .map((word) => word[0].toUpperCase() + word.slice(1))
        .join('');

/*
 * The modes' formulas, as the Compositing and Blending specification has
 * them (the canvas and Photoshop share them): the mix B(backdrop, source)
 * of two straight colors. The GPU's blend pass has the same in WGSL
 * (`render/gpu/blend.ts`); these work out exact results on the CPU.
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
  'hue',
  'saturation',
  'color',
  'luminosity',
]);

const hardLight = (b: number, s: number) =>
  s <= 0.5 ? b * 2 * s : b + (2 * s - 1) - b * (2 * s - 1);

/** The separable modes' formulas for one channel, by mode. */
export const SEPARABLE_BLENDS: Partial<
  Record<BlendMode, (b: number, s: number) => number>
> = {
  'source-over': (_b, s) => s,
  multiply: (b, s) => b * s,
  screen: (b, s) => b + s - b * s,
  overlay: (b, s) => hardLight(s, b),
  darken: (b, s) => Math.min(b, s),
  lighten: (b, s) => Math.max(b, s),
  'color-dodge': (b, s) =>
    b === 0 ? 0 : s >= 1 ? 1 : Math.min(1, b / (1 - s)),
  'color-burn': (b, s) =>
    b >= 1 ? 1 : s <= 0 ? 0 : 1 - Math.min(1, (1 - b) / s),
  'hard-light': hardLight,
  'soft-light': (b, s) => {
    if (s <= 0.5) return b - (1 - 2 * s) * b * (1 - b);
    const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
    return b + (2 * s - 1) * (d - b);
  },
  difference: (b, s) => Math.abs(b - s),
  exclusion: (b, s) => b + s - 2 * b * s,
};

export type Rgb = readonly [number, number, number];

const lum = ([r, g, b]: Rgb) => 0.3 * r + 0.59 * g + 0.11 * b;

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
