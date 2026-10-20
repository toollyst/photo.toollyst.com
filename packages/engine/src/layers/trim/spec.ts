import { prop } from '../../schema';
import { defineLayer } from '../define';

export const trim = defineLayer({
  kind: 'trim',
  label: 'Trim',
  description:
    'Cuts away the edges that are clear, or all one color, as Photoshop’s Trim does.',
  role: 'geometry',
  props: {
    by: prop.select({
      label: 'Based on',
      default: 'clear',
      options: [
        { value: 'clear', label: 'Transparent pixels' },
        { value: 'top-left', label: 'Top left pixel color' },
        { value: 'bottom-right', label: 'Bottom right pixel color' },
      ],
    }),
    top: prop.boolean({ label: 'Top', default: true }),
    bottom: prop.boolean({ label: 'Bottom', default: true }),
    left: prop.boolean({ label: 'Left', default: true }),
    right: prop.boolean({ label: 'Right', default: true }),
  },
});
