import { prop } from '../../schema';
import { defineLayer } from '../define';
import { FIXED_ASPECT_OPTIONS } from '../options';

export const border = defineLayer({
  kind: 'border',
  label: 'Border',
  description:
    'Adds space around the image, pads it to a ratio and rounds the corners.',
  role: 'geometry',
  props: {
    mode: prop.select({
      label: 'Border',
      default: 'even',
      options: [
        { value: 'even', label: 'Even' },
        { value: 'aspect', label: 'Pad to a ratio' },
      ],
    }),
    size: prop.number({
      of: 'short',
      label: 'Width',
      hint: 'A share of the shorter side of the image.',
      default: 5,
      min: 0,
      max: 50,
      step: 0.5,
      unit: '%',
      slider: true,
    }),
    aspect: prop.select({
      label: 'Aspect ratio',
      default: '1:1',
      options: FIXED_ASPECT_OPTIONS,
      visible: (values) => values.mode === 'aspect',
    }),
    bottom: prop.number({
      label: 'Extra at the bottom',
      hint: 'More space below the photo, like a Polaroid.',
      default: 0,
      min: 0,
      max: 60,
      step: 0.5,
      unit: '%',
      slider: true,
      visible: (values) => values.mode === 'even',
    }),
    color: prop.color({ label: 'Color', default: '#ffffff', alpha: true }),
    radius: prop.number({
      of: 'short',
      label: 'Corner radius',
      hint: 'A share of the shorter side. 50% makes a circle or a pill.',
      default: 0,
      min: 0,
      max: 50,
      step: 0.5,
      unit: '%',
      slider: true,
    }),
  },
});
