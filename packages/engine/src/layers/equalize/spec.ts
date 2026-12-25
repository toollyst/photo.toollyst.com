import { prop } from '../../schema';
import { defineLayer } from '../define';

export const equalize = defineLayer({
  kind: 'equalize',
  label: 'Equalize',
  description:
    'Spreads the photo’s levels evenly from black to white, as Photoshop’s Equalize does: a dull, narrow picture opens up.',
  role: 'pixel',
  keepsScene: true,
  props: {
    amount: prop.number({
      label: 'Amount',
      default: 100,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
  },
});
