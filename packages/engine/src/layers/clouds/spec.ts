import { prop } from '../../schema';
import { defineLayer } from '../define';

export const clouds = defineLayer({
  kind: 'clouds',
  label: 'Clouds',
  description:
    'Soft clouds or fibers between two colors, as Photoshop’s Render filters draw them; set the blend to Difference for Difference Clouds.',
  role: 'pixel',
  props: {
    from: prop.color({ label: 'Dark color', default: '#000000' }),
    to: prop.color({ label: 'Light color', default: '#ffffff' }),
    size: prop.number({
      of: 'short',
      label: 'Size',
      hint: 'How big the biggest clouds are, a share of the shorter side.',
      default: 25,
      min: 2,
      max: 200,
      unit: '%',
      slider: true,
    }),
    detail: prop.number({
      label: 'Detail',
      hint: 'How many layers of finer clouds.',
      default: 6,
      min: 1,
      max: 10,
      slider: true,
    }),
    roughness: prop.number({
      label: 'Roughness',
      default: 50,
      min: 0,
      max: 100,
      slider: true,
    }),
    seed: prop.number({
      label: 'Variation',
      hint: 'Another number draws other clouds.',
      default: 1,
      min: 1,
      max: 9999,
    }),
    fibers: prop.boolean({
      label: 'Fibers',
      hint: 'Streaks down the picture, like woven threads, instead of round clouds.',
      default: false,
    }),
  },
});
