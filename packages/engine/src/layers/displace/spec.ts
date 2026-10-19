import { DISPLACE_EDGES } from '../../filters/displace';
import { prop } from '../../schema';
import { defineLayer } from '../define';

export const displace = defineLayer({
  kind: 'displace',
  label: 'Displace',
  description:
    'Photoshop’s Displace: moves each pixel by another photo’s light (a displacement map), its red across and its green down; middle gray stays. Bends a picture over folds or a texture.',
  role: 'pixel',
  props: {
    photos: prop.photos({
      label: 'Map',
      hint: 'The open photo whose light moves the pixels.',
      default: [],
      max: 1,
      selfFirst: false,
    }),
    horizontal: prop.number({
      label: 'Horizontal scale',
      hint: 'At 100 %, the map’s brightest moves a pixel 128 pixels.',
      default: 10,
      min: -999,
      max: 999,
      unit: '%',
      slider: true,
    }),
    vertical: prop.number({
      label: 'Vertical scale',
      default: 10,
      min: -999,
      max: 999,
      unit: '%',
      slider: true,
    }),
    fit: prop.select({
      label: 'Map',
      default: 'stretch',
      options: [
        { value: 'stretch', label: 'Stretch to fit' },
        { value: 'tile', label: 'Tile' },
      ],
    }),
    edges: prop.select({
      label: 'Edges',
      default: 'repeat',
      options: DISPLACE_EDGES.map((value) => ({
        value,
        label: value === 'wrap' ? 'Wrap around' : 'Repeat edge pixels',
      })),
    }),
  },
});
