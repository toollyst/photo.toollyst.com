import { prop } from '../../schema';
import { defineLayer } from '../define';

export const contentAwareScale = defineLayer({
  kind: 'content-aware-scale',
  label: 'Content-aware scale',
  description:
    'Makes the picture narrower, wider, shorter or taller by taking out or doubling its least important parts, so people and things keep their shape while the sky, sea or wall around them gives.',
  role: 'geometry',
  props: {
    width: prop.number({
      label: 'Width',
      unit: '%',
      min: 10,
      max: 300,
      step: 1,
      default: 100,
    }),
    height: prop.number({
      label: 'Height',
      unit: '%',
      min: 10,
      max: 300,
      step: 1,
      default: 100,
    }),
    amount: prop.number({
      label: 'Amount',
      hint: 'How much of the change is content-aware; the rest scales everything alike.',
      unit: '%',
      min: 0,
      max: 100,
      step: 1,
      default: 100,
    }),
    protectSkin: prop.boolean({
      label: 'Protect skin tones',
      hint: 'Keeps people whole.',
      default: false,
    }),
  },
});
