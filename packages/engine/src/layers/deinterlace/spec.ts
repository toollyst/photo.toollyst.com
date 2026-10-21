import { DEINTERLACE_FIELDS, DEINTERLACE_FILLS } from '../../filters/video';
import { prop } from '../../schema';
import { defineLayer } from '../define';

export const deinterlace = defineLayer({
  kind: 'deinterlace',
  label: 'De-interlace',
  description:
    'Photoshop’s De-Interlace: drops a video still’s odd or even lines, caught a moment after the others, and makes them again from the lines kept.',
  role: 'pixel',
  props: {
    field: prop.select({
      label: 'Eliminate',
      default: 'odd',
      options: DEINTERLACE_FIELDS.map((value) => ({
        value,
        label: value === 'odd' ? 'Odd lines' : 'Even lines',
      })),
    }),
    fill: prop.select({
      label: 'Create new lines by',
      default: 'interpolation',
      options: DEINTERLACE_FILLS.map((value) => ({
        value,
        label: value === 'duplication' ? 'Duplication' : 'Interpolation',
      })),
    }),
  },
});
