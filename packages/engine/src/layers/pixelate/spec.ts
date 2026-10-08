import { prop } from '../../schema';
import { defineLayer } from '../define';
import { REGION_PROPS } from '../region';

export const pixelate = defineLayer({
  kind: 'pixelate',
  label: 'Pixelate',
  description:
    'Turns the image into big square pixels, with optional fewer colors.',
  role: 'pixel',
  props: {
    size: prop.number({
      of: 'long',
      label: 'Pixel size',
      hint: 'A share of the longer side of the image.',
      default: 2,
      min: 0.2,
      max: 12,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    levels: prop.number({
      label: 'Colors per channel',
      hint: '0 keeps every color. 2–8 gives a retro, poster look.',
      default: 0,
      min: 0,
      max: 16,
      slider: true,
    }),
    ...REGION_PROPS,
  },
  handles: { type: 'rect', prop: 'area' },
});
