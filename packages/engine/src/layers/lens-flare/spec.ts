import { prop } from '../../schema';
import { defineLayer } from '../define';
import { placeOn } from '../on-picture';

export const lensFlare = defineLayer({
  kind: 'lens-flare',
  label: 'Lens flare',
  description:
    'The glare of a bright light in the lens, its ghosts strung across the picture, as Photoshop’s Lens Flare draws it.',
  role: 'pixel',
  variants: 'lens',
  props: {
    x: placeOn('Light across', { default: 30, down: 'y' }),
    y: placeOn('Light down', { default: 30 }),
    brightness: prop.number({
      label: 'Brightness',
      default: 100,
      min: 10,
      max: 300,
      unit: '%',
      slider: true,
    }),
    lens: prop.select({
      label: 'Lens',
      default: 'zoom',
      options: [
        { value: 'zoom', label: '50–300 mm zoom' },
        { value: 'prime35', label: '35 mm prime' },
        { value: 'prime105', label: '105 mm prime' },
        { value: 'movie', label: 'Movie prime' },
      ],
    }),
    color: prop.color({ label: 'Color', default: '#fff4e0' }),
  },
  handles: {
    type: 'points',
    points: [{ x: 'x', y: 'y', label: 'Where the light is' }],
  },
});
