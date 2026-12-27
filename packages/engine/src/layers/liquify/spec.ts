import { prop } from '../../schema';
import { defineLayer } from '../define';
import { SHARP } from '../sharp';

/**
 * Liquify, as in Photoshop: brush strokes that push, swell, pinch or twirl
 * the picture under the layer (or, on a layer, what is on it), and restore
 * it, smooth how it is moved, or hold a place still. Strokes are in 0–1
 * units of the image, each with its own `mode`, `size` (% of the shorter
 * side), `strength` and `soft`, so they land on the same spot at any size.
 */
export const liquify = defineLayer({
  kind: 'liquify',
  label: 'Liquify',
  description:
    'Pushes, swells, pinches or twirls the picture under it with brush strokes. Restore strokes bring it back.',
  role: 'pixel',
  moves: true,
  props: {
    strokes: prop.strokes({
      label: 'Strokes',
      holds: ['warp'],
      hint: 'Each stroke pushes, swells, pinches, twirls or restores the picture.',
      default: [],
    }),
    amount: prop.number({
      label: 'How much',
      hint: 'How much of what the strokes do is done.',
      default: 100,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    pinned: prop.boolean({
      label: 'Hold the edges',
      hint: 'What is at the picture’s edges stays on them, so nothing is drawn out there.',
      default: false,
      fresh: true,
    }),
    sharp: SHARP,
  },
});
