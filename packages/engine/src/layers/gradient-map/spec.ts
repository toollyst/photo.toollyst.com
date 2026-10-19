import { prop } from '../../schema';
import { defineLayer } from '../define';

export const gradientMap = defineLayer({
  kind: 'gradient-map',
  label: 'Gradient map',
  description:
    'Colors the photo by brightness from a gradient: its darkest parts take the start color, its brightest the end color.',
  role: 'pixel',
  props: {
    from: prop.color({ label: 'Shadows color', default: '#000000' }),
    to: prop.color({ label: 'Highlights color', default: '#ffffff' }),
    stops: prop.stops({
      label: 'Gradient colors',
      hint: 'Colors between the shadows and highlights colors, each at its place along the gradient.',
      default: [],
      ends: ['from', 'to'],
    }),
    reverse: prop.boolean({
      label: 'Reverse',
      hint: 'Dark parts take the end color, bright parts the start color.',
      default: false,
    }),
  },
});
