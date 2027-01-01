import { prop } from '../../schema';
import { defineLayer } from '../define';

const shift = (label: string, hint: string) =>
  prop.number({ label, hint, default: 0, min: -100, max: 100, slider: true });

export const pointColor = defineLayer({
  kind: 'point-color',
  label: 'Point color',
  description:
    'Lightroom’s Point Color and Photoshop’s Replace Color: picks one color and shifts its hue, saturation and lightness, fading out over a range.',
  role: 'pixel',
  keepsScene: true,
  props: {
    color: prop.color({ label: 'Color', default: '#c86432' }),
    hue: prop.number({
      label: 'Hue shift',
      hint: 'Turns the picked color and those near it round the color wheel.',
      default: 0,
      min: -180,
      max: 180,
      unit: '°',
      slider: true,
    }),
    saturation: shift(
      'Saturation shift',
      'Makes the picked color stronger, or takes it out at −100.',
    ),
    lightness: shift(
      'Lightness shift',
      'Makes the picked color lighter or darker.',
    ),
    variance: prop.number({
      label: 'Variance',
      hint: 'Left, the colors near the picked one come together (blotches of skin, a sky of two blues); right, they come apart. Their light stays.',
      default: 0,
      min: -100,
      max: 100,
      slider: true,
    }),
    range: prop.number({
      label: 'Range',
      hint: 'How far from the picked color the change reaches.',
      default: 50,
      min: 0,
      max: 100,
      slider: true,
    }),
  },
});
