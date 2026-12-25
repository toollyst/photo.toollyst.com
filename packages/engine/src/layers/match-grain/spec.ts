import { prop } from '../../schema';
import { defineLayer } from '../define';

export const matchGrain = defineLayer({
  kind: 'match-grain',
  label: 'Match grain',
  description:
    'On a layer over a new background: measures the fine grain of both and makes what is on the layer as grainy as the background, adding grain where it is cleaner and smoothing where it is noisier.',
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
    seed: prop.number({ label: 'Seed', default: 7, min: 1, max: 9999 }),
  },
});
