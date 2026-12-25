import { prop } from '../../schema';
import { defineLayer } from '../define';

export const posterize = defineLayer({
  kind: 'posterize',
  label: 'Posterize',
  description:
    'Leaves only a few levels of each color, for flat poster-like areas.',
  role: 'pixel',
  keepsScene: true,
  props: {
    levels: prop.number({
      label: 'Levels',
      hint: 'How many levels each color keeps, from black to full.',
      default: 4,
      min: 2,
      max: 255,
      slider: true,
    }),
  },
});
