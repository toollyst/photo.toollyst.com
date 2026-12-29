import { prop } from '../../schema';
import { defineLayer } from '../define';

export const image = defineLayer({
  kind: 'image',
  label: 'Image',
  description:
    'Places another open photo, like a logo or a sticker, anywhere on this one.',
  role: 'pixel',
  picture: true,
  content: true,
  overlay: true,
  handles: { type: 'transform', prop: 'placement', shapeOf: 'photos' },
  props: {
    photos: prop.photos({
      label: 'Image',
      hint: 'Open it next to this photo, then pick it here.',
      default: [],
      max: 1,
      selfFirst: false,
    }),
    placement: prop.transform({
      label: 'Placement',
      hint: 'Drag it on the photo. The corners resize it, the round handle turns it.',
      default: { x: 0.35, y: 0.35, width: 0.3, height: 0.3, rotation: 0 },
    }),
    fit: prop.select({
      label: 'Fit',
      default: 'contain',
      options: [
        { value: 'contain', label: 'Whole image' },
        { value: 'cover', label: 'Fill the box' },
        { value: 'stretch', label: 'Stretch' },
      ],
    }),
    radius: prop.number({
      label: 'Corner radius',
      hint: 'Rounds the picture’s corners, as a share of its shorter side. A bent picture keeps its own.',
      default: 0,
      min: 0,
      max: 50,
      unit: '%',
      slider: true,
    }),
  },
});
