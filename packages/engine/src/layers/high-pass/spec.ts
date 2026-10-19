import { prop } from '../../schema';
import { defineLayer } from '../define';

export const highPass = defineLayer({
  kind: 'high-pass',
  label: 'High pass',
  description:
    'Keeps only detail finer than the radius, on gray: set its blend to Overlay or Soft light to sharpen.',
  role: 'pixel',
  props: {
    radius: prop.number({
      label: 'Radius',
      hint: 'Detail finer than this stays.',
      default: 3,
      min: 0.3,
      max: 100,
      step: 0.1,
      unit: 'px',
      slider: true,
    }),
  },
});
