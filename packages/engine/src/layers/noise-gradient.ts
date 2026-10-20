import type { NoiseGradient, NoiseModel } from '../core/noise-gradient';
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

/** A value's key under `prefix`: `roughness`, or `styleGradientRoughness`. */
const keyOf = (prefix: string, key: string) =>
  prefix ? `${prefix}${key[0].toUpperCase()}${key.slice(1)}` : key;

/** A noise gradient's settings under `prefix`, shown when `visible`. */
export function prefixedNoiseProps<P extends string>(
  prefix: P,
  visible: Visible,
): Prefixed<P> {
  return Object.fromEntries(
    Object.entries(noiseGradientProps(visible)).map(([key, each]) => [
      keyOf(prefix, key),
      each,
    ]),
  ) as Prefixed<P>;
}

/**
 * A layer's noise gradient from its values (its keys under `prefix`, its
 * type `<prefix>Type` or `gradientType`); null when its gradient is solid.
 */
export function noiseGradientOf(
  values: Values,
  prefix = '',
): NoiseGradient | null {
  if (values[prefix ? `${prefix}Type` : 'gradientType'] !== 'noise') {
    return null;
  }
  const n = (key: string, fallback: number) => {
    const value = values[keyOf(prefix, key)];
    return typeof value === 'number' ? value : fallback;
  };
  const model = values[keyOf(prefix, 'colorModel')];
  return {
    roughness: n('roughness', 50),
    model: (['rgb', 'hsb', 'lab'].includes(model as string)
      ? model
      : 'rgb') as NoiseModel,
    low: [n('low1', 0), n('low2', 0), n('low3', 0)],
    high: [n('high1', 100), n('high2', 100), n('high3', 100)],
    restrict: values[keyOf(prefix, 'restrict')] === true,
    transparency: values[keyOf(prefix, 'transparency')] === true,
    seed: n('seed', 1),
  };
}

/** A noise gradient as values under `prefix` (the inverse of `noiseGradientOf`). */
export function noiseGradientValues(
  gradient: NoiseGradient,
  prefix = '',
): Values {
  return {
    [prefix ? `${prefix}Type` : 'gradientType']: 'noise',
    [keyOf(prefix, 'roughness')]: gradient.roughness,
    [keyOf(prefix, 'colorModel')]: gradient.model,
    ...Object.fromEntries(
      [0, 1, 2].flatMap((c) => [
        [keyOf(prefix, `low${c + 1}`), gradient.low[c]],
        [keyOf(prefix, `high${c + 1}`), gradient.high[c]],
      ]),
    ),
    [keyOf(prefix, 'restrict')]: gradient.restrict,
    [keyOf(prefix, 'transparency')]: gradient.transparency,
    [keyOf(prefix, 'seed')]: gradient.seed,
  };
}
