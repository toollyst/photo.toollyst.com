import { prop } from '../../schema';
import { defineLayer } from '../define';

export const median = defineLayer({
  kind: 'median',
  label: 'Median',
  description:
    'Photoshop’s Median, Dust & Scratches, Despeckle, Minimum and Maximum: each pixel from its neighbours, to clear specks or grow and shrink light parts.',
  role: 'pixel',
  keepsScene: true,
  props: {
    method: prop.select({
      label: 'Method',
      default: 'median',
      options: [
        { value: 'median', label: 'Median' },
        { value: 'dust', label: 'Dust & scratches' },
        { value: 'despeckle', label: 'Despeckle' },
        { value: 'minimum', label: 'Minimum' },
        { value: 'maximum', label: 'Maximum' },
      ],
    }),
    radius: prop.number({
      label: 'Radius',
      hint: 'How far round each pixel to look.',
      default: 2,
      min: 1,
      max: 40,
      unit: 'px',
      slider: true,
      visible: (values) => values.method !== 'despeckle',
    }),
    threshold: prop.number({
      label: 'Threshold',
      hint: 'Only pixels this different from their neighbours change.',
      default: 20,
      min: 0,
      max: 255,
      slider: true,
      visible: (values) => values.method === 'dust',
    }),
  },
});
