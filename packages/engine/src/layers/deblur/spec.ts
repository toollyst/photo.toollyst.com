import { prop } from '../../schema';
import { defineLayer } from '../define';

/** How broad the shake is that is taken out. */
export type Shake = 'small' | 'medium' | 'large';

/**
 * The blur of a camera that shook or a thing that moved, taken out by the
 * deblur item's model on the device. `strength` mixes the result with the
 * picture as it was; at 0 the model doesn't run.
 */
export const deblur = defineLayer({
  kind: 'deblur',
  label: 'Shake reduction',
  description:
    'Makes a photo blurred by a shaking hand or a moving thing sharp again with an AI model that runs on the device. For blur from a lens out of focus, sharpen instead.',
  role: 'pixel',
  keepsScene: true,
  heavy: true,
  props: {
    strength: prop.number({
      label: 'Strength',
      hint: 'Lower keeps some of the photo as it was, its fine texture too.',
      default: 100,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    shake: prop.select({
      label: 'Shake',
      hint: 'How far things are smeared in the photo’s own pixels: Small up to about 30, Medium up to 50, Large past that. A larger one than there is loses detail.',
      default: 'small',
      options: [
        { value: 'small', label: 'Small' },
        { value: 'medium', label: 'Medium' },
        { value: 'large', label: 'Large' },
      ],
    }),
  },
});
