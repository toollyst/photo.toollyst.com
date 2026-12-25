import { prop } from '../../schema';
import { defineLayer } from '../define';

export const highPass = defineLayer({
  kind: 'high-pass',
  label: 'High pass',
  description:
    'Keeps only detail finer than the radius, on gray: set its blend to Overlay or Soft light to sharpen.',
  role: 'pixel',
  keepsScene: true,
  props: {
    radius: prop.number({
      label: 'Radius',
      hint: 'Detail finer than this stays.',
      default: 3,
      // Photoshop's High Pass takes 0.1–1000 px (RT-180; was 0.3–100).
      min: 0.1,
      max: 1000,
      sliderMin: 0.3,
      sliderMax: 100,
      step: 0.1,
      unit: 'px',
      slider: true,
    }),
  },
});
