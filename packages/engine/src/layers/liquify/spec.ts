import { prop } from '../../schema';
import { defineLayer } from '../define';

/**
 * Liquify, as in Photoshop: brush strokes that push, swell, pinch or twirl
 * the picture under the layer (or, on a layer, what is on it), and restore
 * it. Strokes are in 0–1 units of the image, each with its own `mode`,
 * `size` (% of the shorter side) and `strength`, so they land on the same
 * spot at any size.
 */
export const liquify = defineLayer({
  kind: 'liquify',
  label: 'Liquify',
  description:
    'Pushes, swells, pinches or twirls the picture under it with brush strokes. Restore strokes bring it back.',
  role: 'pixel',
  props: {
    strokes: prop.strokes({
      label: 'Strokes',
      holds: ['warp'],
      hint: 'Each stroke pushes, swells, pinches, twirls or restores the picture.',
      default: [],
    }),
  },
});
