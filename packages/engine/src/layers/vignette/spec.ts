import { prop } from '../../schema';
import { defineLayer } from '../define';

export const vignette = defineLayer({
  kind: 'vignette',
  label: 'Vignette',
  description:
    'Darkens (or lightens) the edges to draw the eye to the middle: mixed with black or white, or moved in stops as Lightroom’s highlight or color priority.',
  role: 'pixel',
  keepsScene: true,
  props: {
    style: prop.select({
      label: 'Style',
      hint: 'Paint overlay mixes in black or white. Highlight priority darkens by stops, bringing back blown highlights. Color priority keeps colors as they are.',
      default: 'paint',
      options: [
        { value: 'paint', label: 'Paint overlay' },
        { value: 'highlight', label: 'Highlight priority' },
        { value: 'color', label: 'Color priority' },
      ],
    }),
    amount: prop.number({
      label: 'Amount',
      hint: 'Below 0 lightens the edges instead.',
      default: 45,
      min: -100,
      max: 100,
      slider: true,
    }),
    size: prop.number({
      label: 'Size',
      hint: 'How much of the middle stays untouched.',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    softness: prop.number({
      label: 'Softness',
      default: 60,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    roundness: prop.number({
      label: 'Roundness',
      hint: '0 follows the shape of the photo, 100 is a circle.',
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    highlights: prop.number({
      label: 'Highlights',
      hint: 'Keeps bright spots bright where the edges darken.',
      default: 0,
      min: 0,
      max: 100,
      slider: true,
      visible: (values) => values.style !== 'paint',
    }),
  },
});
