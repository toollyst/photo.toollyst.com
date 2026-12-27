import { prop } from '../../schema';
import { defineLayer } from '../define';
import { SHARP } from '../sharp';

/**
 * Perspective Warp, as in Photoshop: planes laid along what is flat in the
 * picture under the layer, then their corners moved to change its
 * perspective. Each plane is a stroke of its four corners, clockwise from
 * the top left, in 0–1 of the picture; `warped` holds where they went, in
 * the same order.
 */
export const perspectiveWarp = defineLayer({
  kind: 'perspective-warp',
  label: 'Perspective warp',
  description:
    'Changes the perspective of the picture under it: lay planes along what is flat in it, as a building’s walls, then move their corners; each wall turns as if seen from elsewhere.',
  role: 'pixel',
  moves: true,
  props: {
    planes: prop.strokes({
      label: 'Planes',
      hint: 'Each plane’s four corners where they lie on the picture, clockwise from the top left. Planes beside each other share an edge.',
      default: [],
    }),
    warped: prop.strokes({
      label: 'Warped corners',
      hint: 'Where each plane’s four corners went, in the same order; a plane left out stays as it is.',
      default: [],
    }),
    sharp: SHARP,
  },
});
