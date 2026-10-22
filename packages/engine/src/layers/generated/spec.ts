import { prop } from '../../schema';
import { defineLayer } from '../define';

/**
 * What a model made from words (Photoshop's Generative Fill and Generate
 * Image), kept as pixels: every variation made (assets), the one shown,
 * the words and the seed, so it can be made again or another variation
 * picked. Its box moves, scales and turns it like an image, its mask is
 * where it was asked for, and nothing about it needs the model to draw.
 */
export const generated = defineLayer({
  kind: 'generated',
  label: 'Generated',
  description:
    'What a model on this device made from words, as Generative Fill does: pick a variation, move it, paint its mask.',
  role: 'pixel',
  picture: true,
  content: true,
  overlay: true,
  handles: { type: 'transform', prop: 'placement' },
  props: {
    prompt: prop.text({
      label: 'Prompt',
      hint: 'The words it was made from.',
      default: '',
      maxLength: 1000,
    }),
    variants: prop.assets({ label: 'Variations', default: [], max: 12 }),
    variant: prop.number({
      label: 'Variation',
      hint: 'Which of the variations made shows, counting from 1.',
      default: 1,
      min: 1,
      max: 12,
      step: 1,
    }),
    seed: prop.number({
      label: 'Seed',
      hint: 'Where its randomness started: the same words and seed make the same picture.',
      default: 1,
      min: 0,
      max: 2_147_483_647,
      step: 1,
    }),
    placement: prop.transform({
      label: 'Placement',
      hint: 'Drag it on the photo. The corners resize it, the round handle turns it.',
      default: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
    }),
  },
});
