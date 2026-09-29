import { prop } from '../../schema';
import { defineLayer } from '../define';

export const levels = defineLayer({
  kind: 'levels',
  label: 'Levels',
  description:
    'Sets the black and white points. Auto finds them from the photo, which fixes flat or hazy shots.',
  role: 'pixel',
  props: {
    auto: prop.boolean({ label: 'Automatic', default: true }),
    perChannel: prop.boolean({
      label: 'Fix color cast',
      hint: 'Balances red, green and blue separately, which removes yellow or blue tints.',
      default: true,
      visible: (values) => values.auto === true,
    }),
    clip: prop.number({
      label: 'Clip',
      hint: 'Share of the darkest and brightest pixels allowed to turn pure black or white.',
      default: 0.5,
      min: 0,
      max: 5,
      step: 0.1,
      unit: '%',
      visible: (values) => values.auto === true,
    }),
    black: prop.number({
      label: 'Black point',
      default: 0,
      min: 0,
      max: 250,
      slider: true,
      visible: (values) => values.auto !== true,
    }),
    white: prop.number({
      label: 'White point',
      default: 255,
      min: 5,
      max: 255,
      slider: true,
      visible: (values) => values.auto !== true,
    }),
    gamma: prop.number({
      label: 'Midtones',
      hint: 'Above 1 brightens the middle tones, below 1 darkens them.',
      default: 1,
      min: 0.2,
      max: 3,
      step: 0.05,
      slider: true,
    }),
  },
});
