import { prop } from '../../schema';
import { defineLayer } from '../define';

/**
 * Noise a camera adds in low light or at a high ISO, and the blocks of a
 * heavily compressed JPEG, taken out by the denoise item's model on the
 * device, detail kept. `strength` mixes the result with the picture as it
 * was; at 0 the model doesn't run.
 */
export const denoise = defineLayer({
  kind: 'denoise',
  label: 'AI noise reduction',
  description:
    'Takes out the grain of low-light and high-ISO photos and the blocks of heavy JPEG compression with an AI model that runs on the device, keeping detail.',
  role: 'pixel',
  keepsScene: true,
  heavy: true,
  props: {
    strength: prop.number({
      label: 'Strength',
      hint: 'Lower keeps some of the original grain, so skin and fabric look natural.',
      default: 100,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
  },
});
