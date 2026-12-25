import { prop } from '../../schema';
import { defineLayer } from '../define';

export const mirror = defineLayer({
  kind: 'mirror',
  label: 'Mirror',
  description:
    'Reflects one half of the image onto the other for a symmetrical picture, or one quarter into all four.',
  role: 'pixel',
  variants: 'keep',
  props: {
    keep: prop.select({
      label: 'Reflect',
      default: 'left',
      compass: ['right', 'bottom', 'left', 'top'],
      options: [
        { value: 'left', label: 'Left onto right' },
        { value: 'right', label: 'Right onto left' },
        { value: 'top', label: 'Top onto bottom' },
        { value: 'bottom', label: 'Bottom onto top' },
        { value: 'quad', label: 'Top left into all four' },
      ],
    }),
  },
});
