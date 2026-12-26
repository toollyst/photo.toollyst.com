import { prop } from '../../schema';
import { defineLayer } from '../define';

/**
 * Select and Mask's Decontaminate Colors on the picture itself: what the
 * mask keeps (a foreground cut from the picture) loses, along the mask's
 * soft edge, the color of what was behind it, so a new background put
 * behind or over the rest shows no halo of the old. The mask says what to
 * keep and where its edge is; the layer draws the whole picture.
 */
export const decontaminate = defineLayer({
  kind: 'decontaminate',
  label: 'Decontaminate colors',
  description:
    'The picture under it with the colors along its mask’s soft edge taken from those the mask fully shows: what the mask keeps loses the old background’s color at its edge, for a new one to go in.',
  role: 'pixel',
  // The mask says where the edge is; the whole picture is drawn.
  ownMask: true,
  maskIsInput: true,
  props: {
    amount: prop.number({
      label: 'Amount',
      default: 100,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
  },
});
