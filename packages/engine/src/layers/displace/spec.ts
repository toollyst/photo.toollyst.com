import { DISPLACE_EDGES } from '../../filters/displace';
import { prop } from '../../schema';
import { defineLayer } from '../define';

export const displace = defineLayer({
  kind: 'displace',
  label: 'Displace',
  description:
    'Photoshop’s Displace: moves each pixel by another photo’s light (a displacement map), or by the picture under it, its red across and its green down; middle gray stays. Bends a picture over folds or a texture.',
  role: 'pixel',
  seesThrough: (props) => props.from === 'under',
  props: {
    from: prop.select({
      label: 'Map from',
      hint: 'Another open photo, or the picture under this layer: a design takes the folds of the shirt it is on.',
      default: 'photo',
      options: [
        { value: 'photo', label: 'Another photo' },
        { value: 'under', label: 'The picture under it' },
      ],
    }),
    photos: prop.photos({
      label: 'Map',
      hint: 'The open photo whose light moves the pixels.',
      default: [],
      max: 1,
      selfFirst: false,
      visible: (values) => values.from !== 'under',
    }),
    centered: prop.boolean({
      label: 'Around its average',
      hint: 'Moves by how the map’s light differs from its own average, not from middle gray: its folds move the pixels, not how bright it is.',
      default: false,
    }),
    smooth: prop.number({
      label: 'Map smoothing',
      hint: 'The map blurred first, so its grain doesn’t jitter the picture.',
      default: 0,
      min: 0,
      max: 50,
      unit: 'px',
      slider: true,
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
