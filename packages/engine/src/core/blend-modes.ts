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
 * of two straight colors, 0–1, unclipped. The GPU's blend pass has the
 * same in WGSL (`render/gpu/blend.ts`); these work out exact results on
 * the CPU.
 */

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

function clipColor(c: Rgb): Rgb {
  const l = lum(c);
  const n = Math.min(...c);
  const x = Math.max(...c);
  let [r, g, b] = c;
  if (n < 0) {
    const k = l / (l - n);
    [r, g, b] = [l + (r - l) * k, l + (g - l) * k, l + (b - l) * k];
  }
  if (x > 1) {
    const k = (1 - l) / (x - l);
    [r, g, b] = [l + (r - l) * k, l + (g - l) * k, l + (b - l) * k];
  }
  return [r, g, b];
}

function setLum(c: Rgb, l: number): Rgb {
  const d = l - lum(c);
  return clipColor([c[0] + d, c[1] + d, c[2] + d]);
}

const sat = (c: Rgb) => Math.max(...c) - Math.min(...c);

function setSat(c: Rgb, s: number): Rgb {
  const n = Math.min(...c);
  const x = Math.max(...c);
  if (x <= n) return [0, 0, 0];
  const k = s / (x - n);
  return [(c[0] - n) * k, (c[1] - n) * k, (c[2] - n) * k];
}

/** B(backdrop, source): the mode's mix of two straight colors, 0–1 (Normal for one it doesn't know). */
export function blendColors(mode: string, b: Rgb, s: Rgb): Rgb {
  switch (mode) {
    case 'hue':
      return setLum(setSat(s, sat(b)), lum(b));
    case 'saturation':
      return setLum(setSat(b, sat(s)), lum(b));
    case 'color':
      return setLum(s, lum(b));
    case 'luminosity':
      return setLum(b, lum(s));
  }
  const f = SEPARABLE_BLENDS[mode as BlendMode];
  if (!f) return s;
  return [f(b[0], s[0]), f(b[1], s[1]), f(b[2], s[2])];
}
