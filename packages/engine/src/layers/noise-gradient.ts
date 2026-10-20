import type { NoiseGradient, NoiseModel } from '../core/noise-gradient';
import { prop } from '../schema';

/*
 * Photoshop's Noise gradient as settings a layer takes (the gradient
 * layer, the gradient map): its type, then the roughness, the color model
 * and each channel's range, Restrict Colors, Add Transparency and the
 * variation (Randomize), shown when the type is noise.
 */

type Values = Record<string, unknown>;

const noise = (values: Values) => values.gradientType === 'noise';

/** Whether a gradient runs through its colors (not noise): what shows its colors. */
export const solidGradient = (values: Values) => !noise(values);

/** Solid or noise. */
export const gradientTypeProp = prop.select({
  label: 'Gradient type',
  hint: 'Solid runs through its colors; noise picks colors at random within ranges.',
  default: 'solid',
  options: [
    { value: 'solid', label: 'Solid colors' },
    { value: 'noise', label: 'Noise' },
  ],
});

const CHANNELS = [
  'Red, hue or lightness',
  'Green, saturation or a',
  'Blue, brightness or b',
];

/** One end of a noise gradient's range on a channel of its color model (0–100). */
const end = (
  n: 1 | 2 | 3,
  side: 'from' | 'to',
  visible: (values: Values) => boolean,
) =>
  prop.number({
    label: `Channel ${n} ${side}`,
    hint: CHANNELS[n - 1],
    default: side === 'from' ? 0 : 100,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
    visible,
  });

/** A noise gradient's settings, shown when the gradient is noise. */
export function noiseGradientProps() {
  const visible = noise;
  return {
    roughness: prop.number({
      label: 'Roughness',
      hint: 'Smooth at 0; many sharp bands of color at 100.',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible,
    }),
    colorModel: prop.select({
      label: 'Color model',
      default: 'rgb',
      options: [
        { value: 'rgb', label: 'RGB' },
        { value: 'hsb', label: 'HSB' },
        { value: 'lab', label: 'Lab' },
      ],
      visible,
    }),
    low1: end(1, 'from', visible),
    high1: end(1, 'to', visible),
    low2: end(2, 'from', visible),
    high2: end(2, 'to', visible),
    low3: end(3, 'from', visible),
    high3: end(3, 'to', visible),
    restrict: prop.boolean({
      label: 'Restrict colors',
      hint: 'Keeps the colors from oversaturating.',
      default: false,
      visible,
    }),
    transparency: prop.boolean({
      label: 'Add transparency',
      default: false,
      visible,
    }),
    seed: prop.number({
      label: 'Variation',
      hint: 'Another number picks other random colors (Randomize).',
      default: 1,
      min: 0,
      max: 99999,
      step: 1,
      visible,
    }),
  };
}

/** A layer's noise gradient from its values; null when its gradient is solid. */
export function noiseGradientOf(values: Values): NoiseGradient | null {
  if (!noise(values)) return null;
  const n = (key: string, fallback: number) =>
    typeof values[key] === 'number' ? (values[key] as number) : fallback;
  return {
    roughness: n('roughness', 50),
    model: (['rgb', 'hsb', 'lab'].includes(values.colorModel as string)
      ? values.colorModel
      : 'rgb') as NoiseModel,
    low: [n('low1', 0), n('low2', 0), n('low3', 0)],
    high: [n('high1', 100), n('high2', 100), n('high3', 100)],
    restrict: values.restrict === true,
    transparency: values.transparency === true,
    seed: n('seed', 1),
  };
}
