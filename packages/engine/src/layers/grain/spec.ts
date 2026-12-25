import { prop } from '../../schema';
import { defineLayer } from '../define';

export const grain = defineLayer({
  kind: 'grain',
  label: 'Grain',
  description: 'Film-like noise. The same seed always gives the same grain.',
  role: 'pixel',
  keepsScene: true,
  props: {
    amount: prop.number({
      label: 'Amount',
      default: 30,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    size: prop.number({
      label: 'Grain size',
      default: 1.5,
      min: 1,
      max: 6,
      step: 0.1,
      slider: true,
    }),
    roughness: prop.number({
      label: 'Roughness',
      hint: '0 is even grain; higher clumps it unevenly, like real film.',
      default: 0,
      min: 0,
      max: 100,
      slider: true,
    }),
    color: prop.boolean({
      label: 'Colored grain',
      hint: 'Off is gray grain, like black and white film.',
      default: false,
    }),
    seed: prop.number({ label: 'Seed', default: 7, min: 1, max: 9999 }),
  },
});
