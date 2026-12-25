import { prop } from '../../schema';
import { defineLayer } from '../define';

export const duotone = defineLayer({
  kind: 'duotone',
  label: 'Duotone',
  description:
    'Maps the dark parts to one color and the light parts to another.',
  role: 'pixel',
  keepsScene: true,
  props: {
    shadows: prop.color({ label: 'Shadows', default: '#1b1446' }),
    highlights: prop.color({ label: 'Highlights', default: '#ffb86b' }),
    contrast: prop.number({
      label: 'Contrast',
      default: 0,
      min: -100,
      max: 100,
      slider: true,
    }),
  },
});
