import { prop } from '../../schema';
import { defineLayer } from '../define';

export const brightnessContrast = defineLayer({
  kind: 'brightness-contrast',
  label: 'Brightness/Contrast',
  description:
    'Photoshop’s Brightness/Contrast: lifts or lowers the middle tones and steepens or flattens them, black and white staying where they are; or its legacy way, which moves every tone alike.',
  role: 'pixel',
  keepsScene: true,
  props: {
    brightness: prop.number({
      label: 'Brightness',
      default: 0,
      min: -150,
      max: 150,
      slider: true,
    }),
    contrast: prop.number({
      label: 'Contrast',
      default: 0,
      min: -100,
      max: 100,
      slider: true,
    }),
    legacy: prop.boolean({
      label: 'Use legacy',
      hint: 'Adds the same to every tone and spreads them evenly, as before Photoshop CS3: the darkest and brightest can be lost.',
      default: false,
    }),
  },
});
