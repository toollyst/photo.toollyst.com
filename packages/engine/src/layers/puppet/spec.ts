import { prop } from '../../schema';
import { defineLayer } from '../define';
import { SHARP } from '../sharp';

/**
 * Puppet Warp, as in Photoshop: pins on the picture under the layer (or,
 * on a layer, what is on it); moving some bends the rest round the ones
 * that stay. Each pin is kept as a stroke of two points, where it was put
 * and where it went (one point: a pin that holds), in 0–1 of the picture. A
 * pin that is turned has two more, a place beside where it was put and where
 * that went: whatever turns or mirrors the picture turns them alike.
 */
export const puppet = defineLayer({
  kind: 'puppet',
  label: 'Puppet warp',
  description:
    'Bends the picture under it with pins: move some and the rest of the picture follows, held by the pins that stay, as an arm bends at the elbow.',
  role: 'pixel',
  moves: true,
  props: {
    pins: prop.strokes({
      label: 'Pins',
      hint: 'Each pin is where it was put and where it is now; a pin with one point holds its place. Two more points turn it, and what is round it that far out: a place beside where it was put, and where that goes.',
      default: [],
    }),
    mode: prop.select({
      label: 'Mode',
      hint: 'Rigid keeps every part’s shape and only turns it. Normal also lets parts grow and shrink. Distort lets them stretch and shear too.',
      default: 'normal',
      options: [
        { value: 'rigid', label: 'Rigid' },
        { value: 'normal', label: 'Normal' },
        { value: 'distort', label: 'Distort' },
      ],
    }),
    reach: prop.number({
      label: 'Pin reach',
      hint: 'How far each pin pulls: low keeps the bend near the pins, high spreads it.',
      min: 0.5,
      max: 2,
      step: 0.1,
      default: 1,
    }),
    sharp: SHARP,
  },
});
