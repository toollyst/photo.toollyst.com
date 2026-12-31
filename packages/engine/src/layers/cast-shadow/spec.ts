import { prop } from '../../schema';
import { defineLayer } from '../define';
import { DIAL } from '../on-picture';

export const castShadow = defineLayer({
  kind: 'cast-shadow',
  label: 'Cast shadow',
  description:
    'On a layer over a new background: what is on the layer casts its shadow on the ground from its lowest point, the way the light falls, softer and fainter the further it reaches.',
  role: 'pixel',
  props: {
    angle: prop.number({
      heading: DIAL,
      label: 'Angle',
      hint: 'Which way the shadow falls on the picture: 90 straight away (up), 45 away to the right, −90 toward you (down).',
      default: 60,
      min: -180,
      max: 180,
      step: 0.1,
      unit: '°',
      slider: true,
    }),
    length: prop.number({
      label: 'Length',
      hint: 'How long the shadow is, % of the height of what casts it.',
      default: 60,
      min: 5,
      max: 300,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    softness: prop.number({
      label: 'Softness',
      hint: 'How blurred its far end is, % of the photo’s shorter side; it is sharp where it starts.',
      default: 2,
      min: 0,
      max: 20,
      step: 0.1,
      slider: true,
      of: 'short',
    }),
    darkness: prop.number({
      label: 'Darkness',
      hint: 'How dark the shadow is where it starts.',
      default: 60,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    fade: prop.number({
      label: 'Fade',
      hint: 'How much fainter the shadow is at its far end.',
      default: 70,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    color: prop.color({ label: 'Color', default: '#000000' }),
  },
});
