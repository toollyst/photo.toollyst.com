import { DISPLACE_EDGES } from '../../filters/displace';
import { prop } from '../../schema';
import { defineLayer } from '../define';

const across = (label: string) =>
  prop.number({
    label,
    hint: 'How far this row moves across, as a share of the width; right is more.',
    default: 0,
    min: -100,
    max: 100,
    unit: '%',
    slider: true,
  });

export const shear = defineLayer({
  kind: 'shear',
  label: 'Shear',
  description:
    'Photoshop’s Shear: bends the picture across along a smooth curve through its top, middle and bottom.',
  role: 'pixel',
  props: {
    top: across('Top'),
    middle: { ...across('Middle'), default: 20 },
    bottom: across('Bottom'),
    edges: prop.select({
      label: 'Edges',
      default: 'wrap',
      options: DISPLACE_EDGES.map((value) => ({
        value,
        label: value === 'wrap' ? 'Wrap around' : 'Repeat edge pixels',
      })),
    }),
  },
});
