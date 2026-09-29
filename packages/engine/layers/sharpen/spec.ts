import { prop } from '../../schema';
import { defineLayer } from '../define';

export const sharpen = defineLayer({
  kind: 'sharpen',
  label: 'Sharpen',
  description: 'Crisper edges and detail (unsharp mask).',
  role: 'pixel',
  props: {
    amount: prop.number({
      label: 'Amount',
      default: 80,
      min: 0,
      max: 300,
      unit: '%',
      slider: true,
    }),
    radius: prop.number({
      label: 'Radius',
      hint: 'Small values sharpen fine detail; larger ones add punch.',
      default: 1,
      min: 0.3,
      max: 6,
      step: 0.1,
      unit: 'px',
      slider: true,
    }),
    threshold: prop.number({
      label: 'Threshold',
      hint: 'Leaves smooth areas such as skin and sky alone.',
      default: 4,
      min: 0,
      max: 60,
      slider: true,
    }),
  },
});
