import { prop } from '../../schema';
import { BLEND_MODES, defineLayer } from '../define';

const centered = (values: Record<string, unknown>) =>
  ['radial', 'angle', 'diamond'].includes(values.shape as string);
const noise = (values: Record<string, unknown>) =>
  values.gradientType === 'noise';
const solid = (values: Record<string, unknown>) => !noise(values);

const CHANNELS = [
  'Red, hue or lightness',
  'Green, saturation or a',
  'Blue, brightness or b',
];

/** One end of a noise gradient's range on a channel of its color model (0–100). */
const end = (n: 1 | 2 | 3, side: 'from' | 'to') =>
  prop.number({
    label: `Channel ${n} ${side}`,
    hint: CHANNELS[n - 1],
    default: side === 'from' ? 0 : 100,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
    visible: noise,
  });

export const gradient = defineLayer({
  kind: 'gradient',
  label: 'Gradient',
  description:
    'Paints a gradient over the image, mixed in with a blend mode: color washes, light leaks, sky tints.',
  role: 'pixel',
  content: true,
  props: {
    shape: prop.select({
      label: 'Shape',
      default: 'linear',
      options: [
        { value: 'linear', label: 'Linear' },
        { value: 'radial', label: 'Radial' },
        { value: 'angle', label: 'Angle' },
        { value: 'reflected', label: 'Reflected' },
        { value: 'diamond', label: 'Diamond' },
      ],
    }),
    gradientType: prop.select({
      label: 'Gradient type',
      hint: 'Solid runs through its colors; noise picks colors at random within ranges.',
      default: 'solid',
      options: [
        { value: 'solid', label: 'Solid colors' },
        { value: 'noise', label: 'Noise' },
      ],
    }),
    from: prop.color({
      label: 'Start color',
      default: '#ff6a3d',
      alpha: true,
      visible: solid,
    }),
    to: prop.color({
      label: 'End color',
      default: 'transparent',
      alpha: true,
      visible: solid,
    }),
    stops: prop.stops({
      label: 'Gradient colors',
      hint: 'Colors between the start and end colors, each at its place along the gradient.',
      default: [],
      ends: ['from', 'to'],
      visible: solid,
    }),
    roughness: prop.number({
      label: 'Roughness',
      hint: 'Smooth at 0; many sharp bands of color at 100.',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: noise,
    }),
    colorModel: prop.select({
      label: 'Color model',
      default: 'rgb',
      options: [
        { value: 'rgb', label: 'RGB' },
        { value: 'hsb', label: 'HSB' },
        { value: 'lab', label: 'Lab' },
      ],
      visible: noise,
    }),
    low1: end(1, 'from'),
    high1: end(1, 'to'),
    low2: end(2, 'from'),
    high2: end(2, 'to'),
    low3: end(3, 'from'),
    high3: end(3, 'to'),
    restrict: prop.boolean({
      label: 'Restrict colors',
      hint: 'Keeps the colors from oversaturating.',
      default: false,
      visible: noise,
    }),
    transparency: prop.boolean({
      label: 'Add transparency',
      default: false,
      visible: noise,
    }),
    seed: prop.number({
      label: 'Variation',
      hint: 'Another number picks other random colors (Randomize).',
      default: 1,
      min: 0,
      max: 99999,
      step: 1,
      visible: noise,
    }),
    angle: prop.number({
      label: 'Direction',
      default: 90,
      min: 0,
      max: 360,
      unit: '°',
      slider: true,
      visible: (values) => values.shape !== 'radial',
    }),
    x: prop.number({
      label: 'Center across',
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: centered,
    }),
    y: prop.number({
      label: 'Center down',
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: centered,
    }),
    reach: prop.number({
      label: 'Reach',
      hint: 'How far the gradient spreads before it reaches the end color.',
      visible: (values) => values.shape !== 'angle',
      default: 70,
      min: 5,
      max: 150,
      unit: '%',
      slider: true,
    }),
    mix: prop.select({
      label: 'Mix',
      hint: 'How the gradient mixes with the photo. Screen lightens, multiply darkens.',
      default: 'screen',
      options: BLEND_MODES,
    }),
  },
});
