import { prop } from '../../schema';
import { CANVAS_BLEND_MODES, defineLayer } from '../define';
import {
  gradientTypeProp,
  noiseGradientProps,
  solidGradient,
} from '../noise-gradient';

const centered = (values: Record<string, unknown>) =>
  ['radial', 'angle', 'diamond'].includes(values.shape as string);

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
    gradientType: gradientTypeProp,
    from: prop.color({
      label: 'Start color',
      default: '#ff6a3d',
      alpha: true,
      visible: solidGradient,
    }),
    to: prop.color({
      label: 'End color',
      default: 'transparent',
      alpha: true,
      visible: solidGradient,
    }),
    stops: prop.stops({
      label: 'Gradient colors',
      hint: 'Colors between the start and end colors, each at its place along the gradient.',
      default: [],
      ends: ['from', 'to'],
      visible: solidGradient,
    }),
    ...noiseGradientProps(),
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
      options: CANVAS_BLEND_MODES,
    }),
  },
});
