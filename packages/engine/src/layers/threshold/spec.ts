import { prop } from '../../schema';
import { defineLayer } from '../define';

export const threshold = defineLayer({
  kind: 'threshold',
  label: 'Threshold',
  description:
    'Turns the photo pure black and white: white where it is at least as bright as the level, black elsewhere.',
  role: 'pixel',
  keepsScene: true,
  props: {
    level: prop.number({
      label: 'Level',
      hint: 'Brighter than this becomes white.',
      default: 128,
      min: 1,
      max: 255,
      slider: true,
    }),
  },
});
