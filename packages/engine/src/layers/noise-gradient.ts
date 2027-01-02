import type { Between } from '../core/paint/gradient-mix';
import { noiseKey } from '../core/paint/noise-gradient';
import { prop } from '../schema';

/*
 * Photoshop's Noise gradient as settings a layer takes (the gradient
 * layer, the gradient map, a style's gradient overlay): its type, then the
 * roughness, the color model and each channel's range, Restrict Colors,
 * Add Transparency and the variation (Randomize), shown when the type is
 * noise. A style's keys carry its prefix (`styleGradientRoughness`).
 */

type Values = Record<string, unknown>;
type Visible = (values: Values) => boolean;

const noise = (values: Values) => values.gradientType === 'noise';

/** Whether a gradient runs through its colors (not noise): what shows its colors. */
export const solidGradient = (values: Values) => !noise(values);

/** Solid or noise, shown when `visible`. */
export const gradientTypeOf = (visible?: Visible) =>
  prop.select({
    label: 'Gradient type',
    hint: 'Solid runs through its colors; noise picks colors at random within ranges.',
    default: 'solid',
    options: [
      { value: 'solid', label: 'Solid colors' },
      { value: 'noise', label: 'Noise' },
    ],
    ...(visible ? { visible } : {}),
  });

/** Solid or noise. */
export const gradientTypeProp = gradientTypeOf();

/** How a gradient's colors are mixed (`Between`), shown when `visible`. */
export const betweenOf = (visible: Visible = solidGradient) =>
  prop.select({
    label: 'Between colors',
    hint: 'Even to the eye keeps the middle of far colors clear, not muddy: blue to yellow goes through green, not gray. Eased leaves and reaches each color softly, as Photoshop’s Classic (even to the eye: its Perceptual, by light: its Linear); Smooth is one line through them all.',
    default: 'plain' as Between,
    options: [
      { value: 'plain', label: 'Plain mix' },
      { value: 'even', label: 'Even to the eye' },
      { value: 'eased', label: 'Eased' },
      { value: 'even-eased', label: 'Eased, even to the eye' },
      { value: 'light', label: 'By light' },
      { value: 'light-eased', label: 'Eased, by light' },
      { value: 'smooth', label: 'Smooth' },
    ],
    visible,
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
export function noiseGradientProps(visible: Visible = noise) {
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

type NoiseProps = ReturnType<typeof noiseGradientProps>;
type Prefixed<P extends string> = {
  [K in keyof NoiseProps as `${P}${Capitalize<K & string>}`]: NoiseProps[K];
};

/** A noise gradient's settings under `prefix`, shown when `visible`. */
export function prefixedNoiseProps<P extends string>(
  prefix: P,
  visible: Visible,
): Prefixed<P> {
  return Object.fromEntries(
    Object.entries(noiseGradientProps(visible)).map(([key, each]) => [
      noiseKey(prefix, key),
      each,
    ]),
  ) as Prefixed<P>;
}

/**
 * A shape's or path's gradient fill as noise (Photoshop's shape layers
 * fill with any gradient): its type, then its noise settings under
 * `fillGradient`, shown when `graded` (a linear or radial fill).
 */
export function noiseFillProps(graded: Visible) {
  return {
    fillGradientType: gradientTypeOf(graded),
    ...prefixedNoiseProps(
      'fillGradient',
      (values) => graded(values) && values.fillGradientType === 'noise',
    ),
  };
}

/** The settings a noise gradient fill adds. */
export const NOISE_FILL_KEYS = Object.keys(noiseFillProps(() => true));

/** Whether a fill's gradient runs through its colors (not noise). */
export const solidFill = (values: Values) =>
  values.fillGradientType !== 'noise';

export {
  noiseGradientOf,
  noiseGradientValues,
} from '../core/paint/noise-gradient';
