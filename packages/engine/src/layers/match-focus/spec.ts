import { prop } from '../../schema';
import { defineLayer } from '../define';

export const matchFocus = defineLayer({
  kind: 'match-focus',
  label: 'Match focus',
  description:
    'On a layer over a new background: measures how blurred the edges of the background round it are and how sharp what is on the layer is, and blurs it, outline too, by the difference, so a cut-out sits at the background’s focus.',
  role: 'pixel',
  seesThrough: true,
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
