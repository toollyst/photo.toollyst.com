import { prop } from '../../schema';
import { defineLayer } from '../define';
import {
  betweenOf,
  gradientTypeProp,
  noiseGradientProps,
  solidGradient,
} from '../noise-gradient';

export const gradientMap = defineLayer({
  kind: 'gradient-map',
  label: 'Gradient map',
  description:
    'Colors the photo by brightness from a gradient: its darkest parts take the start color, its brightest the end color.',
  role: 'pixel',
  keepsScene: true,
  props: {
    gradientType: gradientTypeProp,
    from: prop.color({
      label: 'Shadows color',
      default: '#000000',
      visible: solidGradient,
    }),
    to: prop.color({
      label: 'Highlights color',
      default: '#ffffff',
      visible: solidGradient,
    }),
    stops: prop.stops({
      label: 'Gradient colors',
      hint: 'Colors between the shadows and highlights colors, each at its place along the gradient.',
      default: [],
      ends: ['from', 'to'],
      between: 'between',
      visible: solidGradient,
    }),
    between: betweenOf(),
    ...noiseGradientProps(),
    reverse: prop.boolean({
      label: 'Reverse',
      hint: 'Dark parts take the end color, bright parts the start color.',
      default: false,
    }),
  },
});
