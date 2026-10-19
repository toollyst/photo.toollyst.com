import { prop } from '../../schema';
import { defineLayer } from '../define';

export const glitch = defineLayer({
  kind: 'glitch',
  label: 'Glitch',
  description:
    'Digital damage: color channels pulled apart, torn horizontal slices and scan lines.',
  role: 'pixel',
  props: {
    split: prop.number({
      of: 'width',
      label: 'Color split',
      hint: 'How far red and blue slide apart, as a share of the width.',
      default: 0.8,
      min: 0,
      max: 5,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    slices: prop.number({
      label: 'Torn slices',
      default: 8,
      min: 0,
      max: 40,
      slider: true,
    }),
    tear: prop.number({
      label: 'Tear distance',
      default: 3,
      min: 0,
      max: 15,
      step: 0.5,
      unit: '%',
      slider: true,
    }),
    scanlines: prop.number({
      label: 'Scan lines',
      default: 25,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    seed: prop.number({ label: 'Seed', default: 3, min: 1, max: 9999 }),
  },
});
