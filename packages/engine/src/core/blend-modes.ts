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
