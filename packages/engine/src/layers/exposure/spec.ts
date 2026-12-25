import { prop } from '../../schema';
import { defineLayer } from '../define';

export const exposure = defineLayer({
  kind: 'exposure',
  label: 'Exposure',
  description:
    'Photoshop’s Exposure adjustment, in linear light: stops of light, an offset that moves the shadows, and a gamma for the midtones.',
  role: 'pixel',
  keepsScene: true,
  props: {
    exposure: prop.number({
      label: 'Exposure',
      hint: 'Stops: +1 doubles the light.',
      default: 0,
      min: -20,
      max: 20,
      step: 0.01,
      slider: true,
    }),
    offset: prop.number({
      label: 'Offset',
      hint: 'Lifts or deepens the shadows, leaving the highlights nearly as they are.',
      default: 0,
      min: -0.5,
      max: 0.5,
      step: 0.0001,
      slider: true,
    }),
    gamma: prop.number({
      label: 'Gamma',
      hint: 'Above 1 brightens the midtones, below 1 darkens them.',
      default: 1,
      min: 0.01,
      max: 9.99,
      step: 0.01,
      slider: true,
    }),
  },
});
