import { prop } from '../../schema';
import { defineLayer } from '../define';

/** A shadow under the subject shows on a plain or clear background. */
const casts = (values: Record<string, unknown>) =>
  values.background !== 'blur' && Number(values.shadow) > 0;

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
    refine: prop.number({
      of: 'short',
      label: 'Refine edge',
      hint: 'Finds the edge again from the photo, this far each side of the model’s, so it follows the real outline. A share of the shorter side.',
      default: 0,
      min: 0,
      max: 3,
      step: 0.05,
      unit: '%',
      slider: true,
    }),
    shadow: prop.number({
      label: 'Shadow',
      hint: 'A soft shadow under the subject, so it stands on the background instead of floating.',
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: (values) => values.background !== 'blur',
    }),
    shadowSize: prop.number({
      label: 'Shadow width',
      hint: 'A share of the subject’s width.',
      default: 90,
      min: 20,
      max: 200,
      unit: '%',
      slider: true,
      visible: casts,
    }),
    shadowSoftness: prop.number({
      label: 'Shadow softness',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: casts,
    }),
  },
});
