import { prop } from '../../schema';
import { defineLayer } from '../define';

const amount = (label: string, hint?: string) =>
  prop.number({ label, hint, default: 0, min: -100, max: 100, slider: true });

export const adjust = defineLayer({
  kind: 'adjust',
  label: 'Adjust',
  description: 'Light and color corrections.',
  role: 'pixel',
  props: {
    exposure: amount(
      'Exposure',
      'Brightens or darkens like more or less light.',
    ),
    brightness: amount('Brightness'),
    contrast: amount('Contrast'),
    saturation: amount('Saturation'),
    vibrance: amount('Vibrance', 'Boosts muted colors more than strong ones.'),
    temperature: amount('Temperature', 'Cooler (blue) or warmer (yellow).'),
    tint: amount('Tint', 'Greener or more magenta.'),
  },
});
