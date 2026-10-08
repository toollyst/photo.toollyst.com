import { prop } from '../../schema';
import { defineLayer } from '../define';
import { REGION_PROPS } from '../region';

export const blur = defineLayer({
  kind: 'blur',
  label: 'Blur',
  description:
    'Softens the image, everywhere or only inside or outside a frame.',
  role: 'pixel',
  props: {
    radius: prop.number({
      of: 'short',
      label: 'Strength',
      hint: 'A share of the shorter side of the image.',
      default: 1.5,
      min: 0.1,
      max: 10,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    ...REGION_PROPS,
  },
  handles: { type: 'rect', prop: 'area' },
});
