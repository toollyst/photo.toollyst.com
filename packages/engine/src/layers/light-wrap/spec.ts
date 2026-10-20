import { prop } from '../../schema';
import { defineLayer } from '../define';

export const lightWrap = defineLayer({
  kind: 'light-wrap',
  label: 'Light wrap',
  description:
    'On a layer over a new background: the background’s light spills over the edge of what is on the layer, as it does round anything lit from behind, so a cut-out sits in the scene.',
  role: 'pixel',
  props: {
    amount: prop.number({
      label: 'Amount',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    width: prop.number({
      label: 'Width',
      hint: 'How far in from the edge the light reaches, % of the photo’s shorter side.',
      default: 2,
      min: 0.1,
      max: 10,
      step: 0.1,
      slider: true,
      of: 'short',
    }),
    softness: prop.number({
      label: 'Softness',
      hint: 'How soft the background’s light is, % of the photo’s shorter side.',
      default: 3,
      min: 0,
      max: 20,
      step: 0.1,
      slider: true,
      of: 'short',
    }),
    mode: prop.select({
      label: 'Mode',
      hint: 'Screen adds the light; Normal lays the background’s colors over the edge.',
      default: 'screen',
      options: [
        { value: 'screen', label: 'Screen' },
        { value: 'normal', label: 'Normal' },
      ],
    }),
  },
});
