import { prop } from '../../schema';
import { defineLayer } from '../define';

export const custom = defineLayer({
  kind: 'custom',
  label: 'Custom filter',
  description:
    'Photoshop’s Custom filter: each pixel the weighted sum of those round it, by a kernel of your own (3 × 3 or 5 × 5), divided by its scale, plus its offset. Sharpen, emboss or detect edges your way.',
  role: 'pixel',
  props: {
    kernel: prop.text({
      label: 'Kernel',
      hint: '9 or 25 numbers, row by row, the middle one the pixel itself. Anything else leaves the picture as it is.',
      default: '0 -1 0\n-1 5 -1\n0 -1 0',
      multiline: true,
      maxLength: 400,
    }),
    scale: prop.number({
      label: 'Scale',
      hint: 'What the sum is divided by.',
      default: 1,
      min: 1,
      max: 9999,
    }),
    offset: prop.number({
      label: 'Plus',
      hint: 'Added after dividing.',
      default: 0,
      min: -9999,
      max: 9999,
    }),
  },
});
