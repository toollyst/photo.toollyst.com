import { prop } from '../../schema';
import { defineLayer } from '../define';
import { UPRIGHT } from '../on-picture';

export const halftone = defineLayer({
  kind: 'halftone',
  label: 'Halftone',
  description: 'Redraws the image as printed dots, bigger where it is darker.',
  role: 'pixel',
  props: {
    // Photoshop's Color Halftone dots are 4–127 px at most round
    // (RT-180; was 0.3–6%).
    size: prop.number({
      of: 'short',
      label: 'Dot spacing',
      hint: 'A share of the shorter side of the image.',
      default: 1.2,
      min: 0.02,
      max: 12,
      sliderMin: 0.3,
      sliderMax: 6,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    angle: prop.number({
      heading: { ...UPRIGHT, same: 90 },
      label: 'Screen angle',
      default: 45,
      min: 0,
      max: 90,
      unit: '°',
      slider: true,
    }),
    ink: prop.color({ label: 'Ink', default: '#111111' }),
    paper: prop.color({ label: 'Paper', default: '#f5f1e8', alpha: true }),
    contrast: prop.number({
      label: 'Contrast',
      default: 20,
      min: -100,
      max: 100,
      slider: true,
    }),
  },
});
