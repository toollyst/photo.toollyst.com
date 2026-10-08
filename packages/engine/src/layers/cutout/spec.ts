import { prop } from '../../schema';
import { defineLayer } from '../define';

export const cutout = defineLayer({
  kind: 'cutout',
  label: 'Cutout',
  description:
    'Finds the main subject with an AI model that runs on the device, then clears, recolors or blurs the background.',
  role: 'pixel',
  heavy: true,
  props: {
    background: prop.select({
      label: 'Background',
      default: 'transparent',
      options: [
        { value: 'transparent', label: 'Transparent' },
        { value: 'color', label: 'Color' },
        { value: 'blur', label: 'Blurred' },
      ],
    }),
    color: prop.color({
      label: 'Background color',
      default: '#ffffff',
      visible: (values) => values.background === 'color',
    }),
    blur: prop.number({
      of: 'short',
      label: 'Blur strength',
      hint: 'A share of the shorter side of the image.',
      default: 2,
      min: 0.2,
      max: 10,
      step: 0.1,
      unit: '%',
      slider: true,
      visible: (values) => values.background === 'blur',
    }),
    edge: prop.number({
      label: 'Edge sharpness',
      hint: 'Low keeps soft edges such as hair. High cuts cleanly.',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
  },
});
