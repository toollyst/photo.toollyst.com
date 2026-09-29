import { prop } from '../../schema';
import { defineLayer } from '../define';

export const split = defineLayer({
  kind: 'split',
  label: 'Split into files',
  description:
    'Cuts the result into a grid of separate images, e.g. carousel slides or a profile grid. The pixels pass through.',
  role: 'output',
  props: {
    columns: prop.number({
      label: 'Columns',
      default: 3,
      min: 1,
      max: 10,
      slider: true,
    }),
    rows: prop.number({
      label: 'Rows',
      default: 1,
      min: 1,
      max: 10,
      slider: true,
    }),
  },
});
