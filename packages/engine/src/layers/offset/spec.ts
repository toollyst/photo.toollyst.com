import { OFFSET_EDGES } from '../../filters/displace';
import { prop } from '../../schema';
import { defineLayer } from '../define';

const EDGE_LABELS = {
  wrap: 'Wrap around',
  repeat: 'Repeat edge pixels',
  transparent: 'Leave clear',
} as const;

export const offset = defineLayer({
  kind: 'offset',
  label: 'Offset',
  description:
    'Photoshop’s Offset: moves the whole picture across and down, the part that leaves one side coming in at the other (to check a pattern’s seams), the edge pixels held, or clear.',
  role: 'pixel',
  props: {
    horizontal: prop.number({
      label: 'Horizontal',
      hint: 'As a share of the width; right is more.',
      default: 50,
      min: -100,
      max: 100,
      unit: '%',
      slider: true,
    }),
    vertical: prop.number({
      label: 'Vertical',
      hint: 'As a share of the height; down is more.',
      default: 50,
      min: -100,
      max: 100,
      unit: '%',
      slider: true,
    }),
    edges: prop.select({
      label: 'Edges',
      default: 'wrap',
      options: OFFSET_EDGES.map((value) => ({
        value,
        label: EDGE_LABELS[value],
      })),
    }),
  },
});
