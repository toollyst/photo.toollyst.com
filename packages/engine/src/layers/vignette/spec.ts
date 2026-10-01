import { prop } from '../../schema';
import { defineLayer } from '../define';

export const vignette = defineLayer({
  kind: 'vignette',
  label: 'Vignette',
  description: 'Darkens (or lightens) the edges to draw the eye to the middle.',
  role: 'pixel',
  props: {
    amount: prop.number({
      label: 'Amount',
      hint: 'Below 0 lightens the edges instead.',
      default: 45,
      min: -100,
      max: 100,
      slider: true,
    }),
    size: prop.number({
      label: 'Size',
      hint: 'How much of the middle stays untouched.',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    softness: prop.number({
      label: 'Softness',
      default: 60,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    roundness: prop.number({
      label: 'Roundness',
      hint: '0 follows the shape of the photo, 100 is a circle.',
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
  },
});
